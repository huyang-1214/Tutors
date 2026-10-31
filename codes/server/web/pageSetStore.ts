// The Page set store: found pages saved to a folder the learner picks, never inside a Sessions folder, so any new
// Session can take them without fetching. A Page set holds `pages/<name>` (each page's original as fetched, from the
// fetched-pages store), `text/<name>.md` (its main text) and `page-set.json` (its Web links and pages,
// `pageSetIndexSchema`). Saving into a Page set again adds new pages, replaces a page whose address holds new content
// (keeping its file names) and keeps every other page: nothing is ever deleted. Reads and writes only inside the
// chosen folder, every file atomically, the index last, so an interrupted save leaves the Page set as it was. Opening a
// Page set puts its pages back into the fetched-pages store, so a new Session takes them as it takes found pages.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { extensionOf } from "../../shared/fileTypes";
import {
  pageSetIndexSchema,
  type FetchedItem,
  type FoundItem,
  type Language,
  type PageSetIndex,
  type PageSetOpened,
  type PageSetPage,
  type PageSetSaved,
  type WebLink,
} from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { countWords } from "../../shared/words";
import { PageSetError } from "../errors";
import { errnoCode, isInside, lookUpFolder, writeBytesAtomically, writeJsonAtomically } from "../files";
import { convertToText, readHtmlPage } from "../ingest/converters";
import { safeDocumentName, unusedName } from "../ingest/ingest";
import { charsetOfContentType } from "./contentType";
import { readingOf } from "./crawls";
import type { FetchedPagesStore, StoredPage } from "./fetchedPages";

export const pageSetIndexFile = "page-set.json";

export type PageSetStore = {
  // Saves the items (by their id in the fetched-pages store, with the name the form showed) into the folder, as a new
  // Page set or into the one there; refuses with a PageSetError worded in the Language.
  save(folder: string, saving: { webLinks: WebLink[]; pages: FetchedItem[] }): Promise<PageSetSaved>;
  // The Page set's folder as a full path: a folder holding a `page-set.json`; else a PageSetError.
  locate(folder: string): Promise<string>;
  // The Page set's Web links and its pages as found items, each page's file as it is now put into the fetched-pages
  // store with its address and title, so a Session can be made of them without fetching; a page whose file is gone
  // is listed with its problem. A folder without a `page-set.json` that can be read is refused with a PageSetError.
  open(folder: string): Promise<PageSetOpened>;
};

export function createPageSetStore({
  fetchedPages,
  language,
  sessionsFolders,
}: {
  fetchedPages: FetchedPagesStore;
  language: () => Language;
  // The Sessions folders listed, which a Page set is never saved inside.
  sessionsFolders: () => string[];
}): PageSetStore {
  const strings = () => stringsFor(language()).server;

  // The folder as the learner typed it, resolved, and its Page set's index (null for a new Page set); or a refusal.
  const usableFolder = async (typed: string): Promise<{ folder: string; index: PageSetIndex | null }> => {
    const text = strings().pageSet;
    const looked = await lookUpFolder(typed);
    if (looked === null) throw new PageSetError(text.fullPath);
    const { path: folder, found } = looked;
    if (found === "file") throw new PageSetError(text.notAFolder(folder));
    const inSessionsFolder = sessionsFolders().some((sessions) => {
      const root = resolve(sessions).toLowerCase();
      return folder.toLowerCase() === root || folder.toLowerCase().startsWith(root + sep);
    });
    if (inSessionsFolder) throw new PageSetError(text.insideSessionsFolder);
    if (found === "nothing") return { folder, index: null };
    const entries = await readdir(folder);
    if (!entries.includes(pageSetIndexFile)) {
      if (entries.length > 0) throw new PageSetError(text.notAPageSet(folder));
      return { folder, index: null };
    }
    try {
      return {
        folder,
        index: pageSetIndexSchema.parse(JSON.parse(await readFile(join(folder, pageSetIndexFile), "utf8"))),
      };
    } catch {
      throw new PageSetError(text.damaged(folder));
    }
  };

  const save = async (typed: string, saving: { webLinks: WebLink[]; pages: FetchedItem[] }): Promise<PageSetSaved> => {
    const { folder, index } = await usableFolder(typed);
    // Every original is read before anything is written.
    const originals: { item: FetchedItem; stored: StoredPage }[] = [];
    for (const item of saving.pages) {
      const stored = await fetchedPages.read(item.id);
      if (stored === null) throw new PageSetError(strings().web.notFetched(item.name));
      originals.push({ item, stored });
    }

    const pages = [...(index?.pages ?? [])];
    const before = pages.length;
    // Every name in use, by its stem in lower case (Windows ignores case): the index's, and any file left in the
    // folders (by a save cut short, say).
    const usedStems = new Set<string>();
    const markUsed = (path: string): void => void usedStems.add(stemOf(path).toLowerCase());
    for (const page of pages) for (const path of [page.file, page.text]) if (path !== null) markUsed(path);
    for (const sub of ["pages", "text"])
      for (const name of await readdir(join(folder, sub)).catch(() => [])) markUsed(name);

    const writes: { path: string; data: string | Uint8Array }[] = [];
    let added = 0;
    let replaced = 0;
    for (const { item, stored } of originals) {
      const { page, bytes } = stored;
      const at = pages.findIndex((saved) => saved.address === page.finalAddress);
      const existing = at === -1 ? undefined : pages[at]!;
      if (existing?.id === page.sha256) continue;
      const { text, words } = await mainTextOf(stored, item.name);
      let file: string;
      let textFile: string | null;
      if (existing === undefined) {
        const stem = unusedStem(stemOfName(item.name, page.type), usedStems);
        usedStems.add(stem.toLowerCase());
        file = `pages/${stem}${extensionOf(page.type)}`;
        textFile = text === null ? null : `text/${stem}.md`;
        added++;
      } else {
        // A replaced page keeps its file names; one that gained a text takes its page's name for it.
        file = existing.file;
        textFile = text === null ? null : (existing.text ?? `text/${stemOf(existing.file)}.md`);
        replaced++;
      }
      const saved: PageSetPage = {
        file,
        text: textFile,
        address: page.finalAddress,
        title: page.title,
        words,
        type: page.type,
        contentType: page.contentType,
        id: page.sha256,
        savedOn: new Date().toISOString(),
      };
      if (existing === undefined) pages.push(saved);
      else pages[at] = saved;
      writes.push({ path: file, data: bytes });
      if (textFile !== null && text !== null) writes.push({ path: textFile, data: text });
    }

    const webLinks = [...(index?.webLinks ?? [])];
    for (const link of saving.webLinks) {
      const at = webLinks.findIndex((saved) => saved.address === link.address);
      if (at === -1) webLinks.push(link);
      else webLinks[at] = link;
    }

    try {
      await mkdir(join(folder, "pages"), { recursive: true });
      await mkdir(join(folder, "text"), { recursive: true });
      for (const { path, data } of writes) {
        const target = resolve(folder, path);
        // Every path is checked by the index's schema; this is the last guard.
        if (!isInside(folder, target)) throw new Error(`${path} isn't inside ${folder}.`);
        await writeBytesAtomically(target, data);
      }
      await writeJsonAtomically(join(folder, pageSetIndexFile), { version: 1, webLinks, pages } satisfies PageSetIndex);
    } catch (error) {
      const code = errnoCode(error);
      if (code === undefined) throw error;
      throw new PageSetError(strings().pageSet.cantWrite(folder, code));
    }
    return { folder, added, replaced, kept: before - replaced };
  };

  // One save at a time, so two saves into the same Page set never write over each other's index.
  let saving = Promise.resolve();
  return {
    save(folder, request) {
      const done = saving.then(() => save(folder, request));
      saving = done.then(
        () => {},
        () => {},
      );
      return done;
    },

    async locate(typed) {
      const looked = await lookUpFolder(typed);
      const index = looked === null ? null : await stat(join(looked.path, pageSetIndexFile)).catch(() => null);
      if (looked === null || index?.isFile() !== true) throw new PageSetError(strings().pageSet.notOne);
      return looked.path;
    },

    async open(typed) {
      const notOne = strings().pageSet.notOne;
      const looked = await lookUpFolder(typed);
      if (looked === null || looked.found !== "folder") throw new PageSetError(notOne);
      const folder = looked.path;
      let index: PageSetIndex;
      try {
        index = pageSetIndexSchema.parse(JSON.parse(await readFile(join(folder, pageSetIndexFile), "utf8")));
      } catch {
        throw new PageSetError(notOne);
      }
      const usedNames = new Set<string>();
      const items: FoundItem[] = [];
      for (const page of index.pages) {
        const name = unusedName(safeDocumentName(page.file.slice("pages/".length)), usedNames);
        usedNames.add(name.toLowerCase());
        const path = resolve(folder, page.file);
        const bytes = isInside(folder, path) ? await readFile(path).catch(() => null) : null;
        if (bytes === null) {
          items.push({
            id: null,
            name,
            address: page.address,
            type: page.type,
            words: null,
            readable: false,
            problem: strings().pageSet.missingPage,
            alreadyFetched: false,
          });
          continue;
        }
        const original = new Uint8Array(bytes);
        const id = idOf(page, original);
        const { title, words, readable } = await readingOf(page, original);
        const { address, type, contentType } = page;
        await fetchedPages.store(
          { sha256: id, address, finalAddress: address, title: title ?? page.title, type, contentType },
          original,
        );
        items.push({ id, name, address, type, words, readable, alreadyFetched: false });
      }
      return { folder, webLinks: index.webLinks, items };
    },
  };
}

// A page's id in the fetched-pages store, as a crawl would give it: its id when saved while its file is as saved,
// whether that was its bytes' hash or, for a page rendered in the browser, its main text's; else, for a file changed
// since (by hand, say), its bytes' hash.
function idOf(page: PageSetPage, bytes: Uint8Array): string {
  const bytesHash = sha256Of(bytes);
  if (bytesHash === page.id || page.type !== "html") return bytesHash;
  const textHash = sha256Of(readHtmlPage(bytes, charsetOfContentType(page.contentType)).text);
  return textHash === page.id ? textHash : bytesHash;
}

function sha256Of(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

// A page's main text as Markdown and its words: an HTML page's main text, a text file's text, a converted file's
// text; none for a PDF (the server doesn't read its text) or a file that can't be converted.
async function mainTextOf(
  { page, bytes }: StoredPage,
  name: string,
): Promise<{ text: string | null; words: number | null }> {
  switch (page.type) {
    case "html": {
      const { text, words } = readHtmlPage(bytes, charsetOfContentType(page.contentType));
      return { text, words };
    }
    case "pdf":
      return { text: null, words: null };
    case "txt":
    case "md": {
      const text = new TextDecoder().decode(bytes);
      return { text: text.endsWith("\n") ? text : `${text}\n`, words: countWords(text) };
    }
    default:
      try {
        const text = await convertToText(name, page.type, bytes);
        return { text, words: countWords(text) };
      } catch {
        return { text: null, words: null };
      }
  }
}

// The name without its type's extension, made safe as Document names are.
function stemOfName(name: string, type: StoredPage["page"]["type"]): string {
  const extension = extensionOf(type);
  const safe = safeDocumentName(name);
  const stem = safe.toLowerCase().endsWith(extension) ? safe.slice(0, -extension.length) : safe;
  return safeDocumentName(stem);
}

// A file's name without its folder and extension.
function stemOf(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

// `stem`, else `stem (2)`, `stem (3)`… whichever isn't in use yet.
function unusedStem(stem: string, usedStems: ReadonlySet<string>): string {
  for (let copy = 1; ; copy++) {
    const candidate = copy === 1 ? stem : `${stem} (${copy})`;
    if (!usedStems.has(candidate.toLowerCase())) return candidate;
  }
}
