// Crawls: the jobs the new-Session form starts, follows and cancels, one per Web link it crawls. A crawl belongs to no
// Session. It runs the Crawler, keeping each fetched original in the fetched-pages store as it arrives (a job holds
// only what each one is called, its size and whether it is readable), then lists what it found. Ended crawls stay in
// memory for 30 minutes (the 20 that ended last at most), then are unknown, as after a restart. Views are worded in
// the Language when they are read.
import { randomUUID } from "node:crypto";
import { documentTypeOf, extensionOf } from "../../shared/fileTypes";
import type {
  CrawlEnd,
  CrawlRequest,
  CrawlView,
  DocumentType,
  FoundItem,
  Language,
  WebProblem,
} from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { defaultClicks, minReadableWords, parseWebLink, type Reach } from "../../shared/webLinks";
import { countWords } from "../../shared/words";
import { CrawlNotFoundError, WebLinkError } from "../errors";
import { convertToText, readHtmlPage } from "../ingest/converters";
import { safeDocumentName, unusedName } from "../ingest/ingest";
import { charsetOfContentType } from "./contentType";
import type { CrawlResult, Crawler, FetchedOriginal } from "./crawler";
import type { FetchedPagesStore } from "./fetchedPages";

export type Crawls = {
  // Starts crawling the link in the background, or refuses a link that isn't an http or https address.
  start(request: CrawlRequest): CrawlView;
  // Whether the crawl is known: running, or ended and not yet forgotten.
  has(crawlId: string): boolean;
  view(crawlId: string): CrawlView;
  // Calls `listener` with the crawl's view now, then at each change until it ends; returns the unsubscribe.
  subscribe(crawlId: string, listener: (view: CrawlView) => void): () => void;
  // Stops the crawl, keeping what was found, and answers once it has ended (at once for an ended crawl).
  cancel(crawlId: string): Promise<CrawlView>;
};

// A found item before it is worded: its problem as the Crawler gave it.
type Found = Omit<FoundItem, "problem"> & { problem?: WebProblem };

// How a crawl ended; a refusal of null is a crawl the app itself failed.
type Ended =
  | { state: CrawlEnd; items: Found[]; duplicates: number; noBrowser: boolean }
  | { state: "refused"; refusal: WebProblem | null };

type Job = {
  id: string;
  url: string;
  maxPages: number;
  reach: Reach;
  // Linked from this page's clicks; undefined for Under this address.
  clicks: number | undefined;
  progress: { found: number; fetching: string | null; rendering: boolean };
  ended: Ended | null;
  // When it ended, by `now`; null while it runs.
  endedAt: number | null;
  controller: AbortController;
  listeners: Set<(view: CrawlView) => void>;
  finished: Promise<void>;
};

// How long an ended crawl is kept for Start to name its items, and how many ended crawls are kept at most.
const keptEndedMs = 30 * 60_000;
const maxEndedJobs = 20;

// `now` is the clock ended crawls are forgotten by.
export function createCrawls({
  crawler,
  fetchedPages,
  language,
  now = Date.now,
}: {
  crawler: Crawler;
  fetchedPages: FetchedPagesStore;
  language: () => Language;
  now?: () => number;
}): Crawls {
  const jobs = new Map<string, Job>();

  // Forgets ended crawls older than 30 minutes, and all but the 20 that ended last; running crawls stay.
  const prune = (): void => {
    const ended = [...jobs.values()]
      .filter((job): job is Job & { endedAt: number } => job.endedAt !== null)
      .sort((a, b) => b.endedAt - a.endedAt);
    ended.forEach((job, index) => {
      if (index >= maxEndedJobs || now() - job.endedAt > keptEndedMs) jobs.delete(job.id);
    });
  };

  const jobOf = (crawlId: string): Job => {
    prune();
    const job = jobs.get(crawlId);
    if (job === undefined) throw new CrawlNotFoundError();
    return job;
  };

  const viewOf = (job: Job): CrawlView => {
    const strings = stringsFor(language()).server.web;
    const { id, url, maxPages, reach, clicks } = job;
    const fields = { id, url, maxPages, reach, ...(clicks === undefined ? {} : { clicks }) };
    const { ended } = job;
    if (ended === null) return { ...fields, state: "running", ...job.progress };
    if (ended.state === "refused") {
      return {
        ...fields,
        state: "refused",
        refusal: ended.refusal === null ? strings.crawlFailed : strings.refusal(ended.refusal),
      };
    }
    const items = ended.items.map(({ problem, ...item }) =>
      problem === undefined ? item : { ...item, problem: strings.problem(problem) },
    );
    const onlyStartPage = reach === "under" && ended.state === "done" && items.length === 1;
    const { state, duplicates, noBrowser } = ended;
    return { ...fields, state, items, duplicates, onlyStartPage, noBrowser };
  };

  const changed = (job: Job): void => {
    const view = viewOf(job);
    for (const listener of job.listeners) listener(view);
  };

  const run = async (job: Job): Promise<void> => {
    // What each fetched original holds, read as it arrived: only this is kept, the bytes go to the store.
    const readings = new Map<string, Reading>();
    try {
      const result = await crawler.crawl(job.url, {
        maxPages: job.maxPages,
        reach: job.reach,
        ...(job.clicks === undefined ? {} : { clicks: job.clicks }),
        signal: job.controller.signal,
        onProgress: (progress) => {
          job.progress = progress;
          changed(job);
        },
        keep: async (original, bytes) => {
          const alreadyFetched = await fetchedPages.has(original.sha256);
          const reading = await readingOf(original, bytes);
          const { sha256, address, finalAddress, type, contentType, validators } = original;
          if (!alreadyFetched) {
            await fetchedPages.store({ sha256, address, finalAddress, title: reading.title, type, contentType }, bytes);
          }
          await fetchedPages.remember({ address, sha256, ...validators });
          readings.set(original.sha256, { ...reading, alreadyFetched });
        },
      });
      job.ended = endedOf(result, readings);
    } catch (error) {
      console.error(error);
      job.ended = { state: "refused", refusal: null };
    }
    job.endedAt = now();
    changed(job);
    job.listeners.clear();
    prune();
  };

  return {
    start({ url, maxPages, reach, clicks }) {
      const link = parseWebLink(url);
      if ("problem" in link) throw new WebLinkError(stringsFor(language()).server.web.refusal(link.problem));
      const job: Job = {
        id: randomUUID(),
        url,
        maxPages,
        reach,
        clicks: reach === "linked" ? (clicks ?? defaultClicks) : undefined,
        progress: { found: 0, fetching: null, rendering: false },
        ended: null,
        endedAt: null,
        controller: new AbortController(),
        listeners: new Set(),
        finished: Promise.resolve(),
      };
      jobs.set(job.id, job);
      job.finished = run(job);
      return viewOf(job);
    },

    has(crawlId) {
      prune();
      return jobs.has(crawlId);
    },

    view: (crawlId) => viewOf(jobOf(crawlId)),

    subscribe(crawlId, listener) {
      const job = jobOf(crawlId);
      listener(viewOf(job));
      if (job.ended !== null) return () => {};
      job.listeners.add(listener);
      return () => job.listeners.delete(listener);
    },

    async cancel(crawlId) {
      const job = jobOf(crawlId);
      job.controller.abort();
      await job.finished;
      return viewOf(job);
    },
  };
}

// A fetched original's title, size and readability, and whether the store held it before this crawl.
type Reading = { title: string | null; words: number | null; readable: boolean; alreadyFetched: boolean };

// Lists the items, leaving out duplicates (their content is listed once, at the item that has it) but counting them.
// Each fetched item's name is unique within the crawl.
function endedOf(result: CrawlResult, readings: Map<string, Reading>): Ended {
  if (result.end === "refused") return { state: "refused", refusal: result.refusal };
  const usedNames = new Set<string>();
  const items: Found[] = [];
  for (const item of result.items) {
    if (item.kind === "duplicate") continue;
    if (item.kind === "failed") {
      items.push({
        id: null,
        name: documentNameOf(null, item.address, item.type),
        address: item.address,
        type: item.type,
        words: null,
        readable: false,
        problem: item.problem,
        alreadyFetched: false,
      });
      continue;
    }
    const reading = readings.get(item.sha256);
    if (reading === undefined) throw new Error(`${item.address} was fetched but never kept.`);
    const { title, words, readable, alreadyFetched } = reading;
    const name = unusedName(documentNameOf(title, item.finalAddress, item.type), usedNames);
    usedNames.add(name.toLowerCase());
    items.push({ id: item.sha256, name, address: item.finalAddress, type: item.type, words, readable, alreadyFetched });
  }
  const duplicates = result.items.filter((item) => item.kind === "duplicate").length;
  return { state: result.end, items, duplicates, noBrowser: result.noBrowser };
}

// A fetched item's title (an HTML page's), its word count (null for a PDF, whose text the server doesn't read) and
// whether it has anything to read: a page needs 30 words of main text, any other file a word (a PDF only bytes); a
// file that can't be converted has nothing. A Page set's pages are read the same way.
export async function readingOf(
  { type, contentType }: Pick<FetchedOriginal, "type" | "contentType">,
  bytes: Uint8Array,
): Promise<Omit<Reading, "alreadyFetched">> {
  const hasWords = (words: number) => ({ title: null, words, readable: words > 0 });
  switch (type) {
    case "html": {
      const { title, words } = readHtmlPage(bytes, charsetOfContentType(contentType));
      return { title, words, readable: words >= minReadableWords };
    }
    case "pdf":
      return { title: null, words: null, readable: bytes.length > 0 };
    case "txt":
    case "md":
      return hasWords(countWords(new TextDecoder().decode(bytes)));
    default:
      try {
        return hasWords(countWords(await convertToText(`file${extensionOf(type)}`, type, bytes)));
      } catch {
        return hasWords(0);
      }
  }
}

// Long enough to tell pages apart, short enough for Windows paths.
const maxNameLength = 100;

// An item's Document name: its title, else its address's last part, with its type's extension and made safe as
// Document names are (a slash in a title is no folder).
function documentNameOf(title: string | null, address: string, type: DocumentType | null): string {
  const base = (title ?? "").replace(/\s+/g, " ").trim() || lastPartOf(address);
  let stem = base
    .replace(/[\\/]/g, "-")
    .slice(0, maxNameLength)
    .replace(/[ .]+$/, "");
  if (stem === "") stem = "_";
  return safeDocumentName(type === null || documentTypeOf(stem) === type ? stem : `${stem}${extensionOf(type)}`);
}

// The address's last path segment, decoded ("intro.html", "guide" for `/guide/`), else its host name.
function lastPartOf(address: string): string {
  const url = new URL(address);
  const segment = url.pathname
    .split("/")
    .filter((part) => part !== "")
    .at(-1);
  if (segment === undefined) return url.hostname;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
