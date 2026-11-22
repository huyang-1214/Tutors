// SessionStore: the only module touching Session folders. Every record read or written is checked against the
// shared schema, every write is atomic (temp file, then rename) and every path stays inside the Sessions folder.
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { documentTypeOf, extensionOf, isConverted, readAsItIs } from "../../shared/fileTypes";
import { isLessonDone } from "../../shared/lessonProgress";
import type { z } from "zod";
import {
  grillProgressSchema,
  learnProgressSchema,
  maxDirectionsLength,
  modeSchema,
  renderedFilesSchema,
  sessionSchema,
  type CopyPrefill,
  type DamagedFolder,
  type DocumentView,
  type FetchedItem,
  type GrillProgress,
  type Language,
  type LearnProgress,
  type Mode,
  type Model,
  type RestoreRequest,
  type Session,
  type SessionDocument,
  type SessionListItem,
  type WebLink,
} from "../../shared/schemas";
import { sessionNameFormatProblem, sessionNameProblem, suggestCopyName } from "../../shared/sessionName";
import { stringsFor } from "../../shared/strings";
import type { NameRuleStrings } from "../../shared/strings/home";
import { overlayGrill, overlayLearn, overlaySession, type SessionRecords } from "../../shared/translations";
import type { DocumentTexts } from "../../shared/visualChecks";
import { countWords } from "../../shared/words";
import {
  DocumentError,
  DocumentNotFoundError,
  FilesNotWrittenError,
  InvalidFolderError,
  SessionNameError,
  SessionNotFoundError,
  SessionRuleError,
} from "../errors";
import {
  errnoCode,
  isInside,
  lookUpFolder,
  orNullIfMissing,
  removeWithRetries,
  writeJsonAtomically,
  writeTextAtomically,
} from "../files";
import type { DroppedDocument, Ingest } from "../ingest/ingest";
import type { PdfTexts } from "../ingest/pdfText";
import { renderLearnFiles } from "../learn/lessonDocuments";
import { charsetOfContentType } from "../web/contentType";
import type { FetchedPagesStore } from "../web/fetchedPages";
import { pageSetIndexFile } from "../web/pageSetStore";
import { renderGlossaryFile, renderSummaryFile } from "./markdown";

export type NewSession = {
  name: string;
  directions: string;
  model: Model;
  startedWith: Mode;
  documents: DroppedDocument[];
  // A Copy: the original Session's id, and the names of its Documents to keep, copied from its folder. Kept
  // Documents need the original.
  copiedFrom: string | undefined;
  keptFileNames: string[];
  // A crawl's items to make Documents of, read from the fetched-pages store (never fetched again), and the Web links
  // the learner gave, each with its Reach.
  fetchedItems: FetchedItem[];
  webLinks: WebLink[];
};

export type SessionStore = {
  readonly sessionsFolder: string;
  // Every folder in the Sessions folder: no new Session may take one of these names.
  existingFolderNames(): Promise<string[]>;
  // The Sessions not removed, most recently changed first, and every folder that can't be opened as a Session.
  list(): Promise<{ sessions: SessionListItem[]; damagedFolders: DamagedFolder[] }>;
  // The Sessions deleted with their folder kept, most recently removed first.
  listRemoved(): Promise<SessionListItem[]>;
  create(input: NewSession): Promise<Session>;
  // Deletes a Session: hidden from the lists (restorable), or with `deleteFolder` its folder and Claude's
  // transcripts for it gone for good.
  remove(sessionId: string, options: { deleteFolder: boolean }): Promise<void>;
  // What "⧉ Copy as new session" fills the new-Session form with, from a Session not removed.
  copyPrefill(sessionId: string): Promise<CopyPrefill>;
  // Brings a removed Session back, or copies a Session folder in from elsewhere. Returns its id.
  restore(request: RestoreRequest): Promise<string>;
  read(sessionId: string): Promise<Session>;
  // The Session as the app shows it: a removed one is unknown until it is restored, so nothing shows it or writes
  // into it.
  readLive(sessionId: string): Promise<Session>;
  // Saves the Session record (stamping updatedAt) and renders its glossary file and Summary file.
  write(session: Session): Promise<Session>;
  // Grill progress, or null before Grill has started.
  readGrill(sessionId: string): Promise<GrillProgress | null>;
  // Saves Grill progress and renders its Summary file, or removes it when Grill has no Summary.
  writeGrill(sessionId: string, grill: GrillProgress): Promise<void>;
  // Learn progress, or null before Learn has started.
  readLearn(sessionId: string): Promise<LearnProgress | null>;
  // Saves Learn progress and renders Learn's saved pages from it (as does `write`, for the glossary they show).
  writeLearn(sessionId: string, learn: LearnProgress): Promise<void>;
  // A Session's records together: the Session and each Mode's progress (null before that Mode starts).
  readRecords(sessionId: string): Promise<SessionRecords>;
  // Saves the records given, as `write`, `writeGrill` and `writeLearn` do, but every record before any file is
  // rendered, and the files once. A Mode's progress given as null (not started) is left as it is. Returns the Session
  // as saved, or as it is when not given.
  writeRecords(sessionId: string, records: Partial<SessionRecords>): Promise<Session>;
  // Writes the Session's files again from its saved records: the glossary file, the Summary file and Learn's saved
  // pages.
  writeFiles(sessionId: string): Promise<void>;
  // Renders the Summary file and Learn's saved pages again when they were last rendered in another Language than the
  // current one: how they follow a switch once the Session is opened.
  renderFilesInLanguage(sessionId: string): Promise<void>;
  // Deletes the whole `learn/` folder: Learn's progress, its Lessons' pages and the reference sheets.
  deleteLearnFolder(sessionId: string): Promise<void>;
  // A saved Learn page or its stylesheet, by its path in `learn/`; anything else there is not found.
  readLearnFile(sessionId: string, path: string): Promise<ServedFile>;
  // A file in `docs/` (a Document copy, its text or its PDF), by its path there, as saved pages link to them. Only
  // PDF and plain text are viewed; anything else is a download.
  readDocsFile(sessionId: string, path: string): Promise<DocumentContent>;
  // The Session folder's path: Claude's working directory for this Session.
  sessionFolder(sessionId: string): string;
  // A Document as the source viewer opens it, found by its name in the Session record, never by a path from a
  // request. Only PDF or plain text are viewed; any other original is a download, so no Document ever runs as a
  // web page.
  readDocument(sessionId: string, fileName: string, view: DocumentView): Promise<DocumentContent>;
  // Every Document's text the Visual checks hold numbers to, by its name in the Session: its extracted text, the copy
  // itself for one read as plain text, or a PDF's text layer (read once and cached by content). A Word or PowerPoint
  // Document's PDF export isn't read: its extracted text is used. A scanned or locked PDF has no text (""), nor has a
  // file that is missing, lies outside the Session folder or isn't the content the Session lists.
  readDocumentTexts(sessionId: string): Promise<DocumentTexts>;
  // Deletes the transcript of one of the Session's Claude conversations: `<id>.jsonl` and the `<id>/` folder beside
  // it, in Claude's projects folder for the Session folder. Every other conversation's stays.
  deleteTranscript(sessionId: string, sdkSessionId: string): Promise<void>;
};

export type DocumentContent =
  | { bytes: Uint8Array<ArrayBuffer>; contentType: "application/pdf" | "text/plain; charset=utf-8" }
  | { bytes: Uint8Array<ArrayBuffer>; contentType: "application/octet-stream"; downloadName: string };

export type ServedFile = {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: "text/html; charset=utf-8" | "text/css; charset=utf-8";
};

const recordFile = "session.json";
const glossaryFile = "GLOSSARY.md";
const grillFile = join("grill", "grill.json");
const summaryFile = join("grill", "summary.md");
const learnFolder = "learn";
const learnFile = join(learnFolder, "learn.json");
// The Language the Summary file and Learn's saved pages were last rendered in.
const renderedInFile = "rendered.json";

// `claudeConfigDir` is Claude's own folder (`~/.claude`, or CLAUDE_CONFIG_DIR), which holds the transcripts. Ingest
// checks, converts and writes a new Session's Documents; `fetchedPages` holds the originals a crawl fetched. `language`
// is read whenever the Summary file or Learn's saved pages are rendered, so their fixed text follows the Language from
// the next write on, and whenever a Session name is checked, for the name rules' messages. `pdfTexts` reads PDF
// Documents' text layers.
export function createSessionStore(
  sessionsFolder: string,
  claudeConfigDir: string,
  ingest: Ingest,
  fetchedPages: FetchedPagesStore,
  language: () => Language,
  pdfTexts: PdfTexts,
): SessionStore {
  // The Session name rules' messages in the current Language, read when a name is checked.
  const nameRules = (): NameRuleStrings => stringsFor(language()).home.nameRules;

  // A Session id must be a valid name naming a folder directly inside the Sessions folder; anything else is unknown.
  const sessionFolder = (sessionId: string): string => {
    if (sessionNameFormatProblem(sessionId, nameRules()) !== null) throw new SessionNotFoundError();
    return resolve(sessionsFolder, sessionId);
  };

  const existingFolderNames = async (): Promise<string[]> => {
    const entries = (await orNullIfMissing(readdir(sessionsFolder, { withFileTypes: true }))) ?? [];
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  };

  const read = async (sessionId: string): Promise<Session> => {
    let text: string;
    try {
      text = await readFile(join(sessionFolder(sessionId), recordFile), "utf8");
    } catch {
      throw new SessionNotFoundError();
    }
    return parseRecord(sessionSchema, text, `The Session record of “${sessionId}”`);
  };

  const readLive = async (sessionId: string): Promise<Session> => {
    const session = await read(sessionId);
    if (session.removedAt !== undefined) throw new SessionNotFoundError();
    return session;
  };

  const readGrill = async (sessionId: string): Promise<GrillProgress | null> => {
    await read(sessionId);
    const text = await readIfThere(join(sessionFolder(sessionId), grillFile));
    return text === null ? null : parseRecord(grillProgressSchema, text, `The Grill progress of “${sessionId}”`);
  };

  const readLearn = async (sessionId: string): Promise<LearnProgress | null> => {
    await read(sessionId);
    const text = await readIfThere(join(sessionFolder(sessionId), learnFile));
    return text === null ? null : parseRecord(learnProgressSchema, text, `The Learn progress of “${sessionId}”`);
  };

  const writeGlossaryFile = (folder: string, session: Session): Promise<void> =>
    writeTextAtomically(join(folder, glossaryFile), renderGlossaryFile(session.glossary));

  // The record and the glossary file rendered from it, written together on every save.
  const writeRecord = async (folder: string, session: Session): Promise<void> => {
    await writeJsonAtomically(join(folder, recordFile), sessionSchema.parse(session));
    await writeGlossaryFile(folder, session);
  };

  // Rendered while Grill has a Summary, removed otherwise.
  const writeSummaryFile = async (
    folder: string,
    session: Session,
    grill: GrillProgress | null,
    shownIn: Language,
  ): Promise<void> => {
    const path = join(folder, summaryFile);
    const shown = grill === null ? null : overlayGrill(grill, shownIn);
    if (shown?.summary === undefined) await rm(path, { force: true });
    else
      await writeTextAtomically(
        path,
        renderSummaryFile(overlaySession(session, shownIn), shown, shown.summary, shownIn),
      );
  };

  // Learn's saved pages, rendered afresh from the records, so a glossary edit or a rewritten Lesson reaches them. A
  // page no Lesson or sheet has any more is removed.
  const writeLearnFiles = async (
    folder: string,
    session: Session,
    learn: LearnProgress,
    shownIn: Language,
  ): Promise<void> => {
    const files = renderLearnFiles(overlaySession(session, shownIn), overlayLearn(learn, shownIn), shownIn);
    for (const [path, content] of files) {
      const target = join(folder, learnFolder, path);
      await mkdir(dirname(target), { recursive: true });
      await writeTextAtomically(target, content);
    }
    for (const pagesFolder of ["lessons", "reference"]) {
      const pages = (await orNullIfMissing(readdir(join(folder, learnFolder, pagesFolder)))) ?? [];
      for (const page of pages) {
        if (!files.has(`${pagesFolder}/${page}`))
          await rm(join(folder, learnFolder, pagesFolder, page), { force: true });
      }
    }
  };

  // The Language the Summary file and Learn's saved pages were last rendered in; null when that isn't known (nothing
  // rendered since Translations came in, or the file is damaged), which counts as another Language.
  const renderedIn = async (folder: string): Promise<Language | null> => {
    const text = await readIfThere(join(folder, renderedInFile)).catch(() => null);
    if (text === null) return null;
    const checked = checkRecord(renderedFilesSchema, text);
    return !checked.notJson && checked.result.success ? checked.result.data.language : null;
  };

  // Renders the Summary file and Learn's saved pages a save changed (`grill`, `learn`: the ones given), each piece in
  // its version in the current Language, else its original, with the fixed text in that Language. Files last
  // rendered in another Language are all rendered again with them, so they never mix Languages.
  const renderFiles = async (
    sessionId: string,
    session: Session,
    changed: { grill?: GrillProgress | null; learn?: LearnProgress | null },
  ): Promise<void> => {
    const folder = sessionFolder(sessionId);
    const shownIn = language();
    const stale = (await renderedIn(folder)) !== shownIn;
    const grill = changed.grill !== undefined ? changed.grill : stale ? await readGrill(sessionId) : undefined;
    const learn = changed.learn !== undefined ? changed.learn : stale ? await readLearn(sessionId) : undefined;
    if (grill !== undefined) await writeSummaryFile(folder, session, grill, shownIn);
    if (learn !== undefined && learn !== null) await writeLearnFiles(folder, session, learn, shownIn);
    if (stale)
      await writeJsonAtomically(join(folder, renderedInFile), renderedFilesSchema.parse({ language: shownIn }));
  };

  // Saves the records given (a Mode's progress given as null is left as it is), stamping the Session's updatedAt,
  // and then renders the files they show, once. Every record is written before any file is rendered, so a file that
  // can't be written never loses a record: that fails as a FilesNotWrittenError. Returns the Session as saved, or as it
  // is when not given.
  const saveRecords = async (sessionId: string, records: Partial<SessionRecords>): Promise<Session> => {
    // Only a Session that exists can be saved: a write never creates a folder.
    let session = await read(sessionId);
    const folder = sessionFolder(sessionId);
    if (records.session !== undefined) {
      session = { ...records.session, updatedAt: new Date().toISOString() };
      await writeJsonAtomically(join(folder, recordFile), sessionSchema.parse(session));
    }
    const changed: { grill?: GrillProgress | null; learn?: LearnProgress | null } = {};
    if (records.grill !== undefined && records.grill !== null) {
      const path = join(folder, grillFile);
      await mkdir(dirname(path), { recursive: true });
      changed.grill = grillProgressSchema.parse(records.grill);
      await writeJsonAtomically(path, changed.grill);
    }
    if (records.learn !== undefined && records.learn !== null) {
      const path = join(folder, learnFile);
      await mkdir(dirname(path), { recursive: true });
      changed.learn = learnProgressSchema.parse(records.learn);
      await writeJsonAtomically(path, changed.learn);
    }
    // The Summary file and Learn's pages show the glossary and Key ideas too.
    if (records.session !== undefined) {
      if (changed.grill === undefined) changed.grill = await readGrill(sessionId);
      if (changed.learn === undefined) changed.learn = await readLearn(sessionId);
    }
    try {
      if (records.session !== undefined) await writeGlossaryFile(folder, session);
      await renderFiles(sessionId, session, changed);
    } catch (error) {
      throw new FilesNotWrittenError(error);
    }
    return session;
  };

  // The bytes of the original's Documents a Copy keeps, found by name in its record and read from its folder, under
  // the names they have there. A web Document keeps its address, and is read in the charset its server declared, as
  // the fetched-pages store recorded it for its content. The original is only read.
  const keptDocuments = async (original: Session, fileNames: string[]): Promise<DroppedDocument[]> => {
    const folder = sessionFolder(original.id);
    return Promise.all(
      fileNames.map(async (fileName) => {
        const document = original.files.find(({ name }) => name === fileName);
        if (document === undefined) throw new DocumentError(`${fileName} isn't a document of “${original.title}”.`);
        const path = resolve(folder, document.path);
        if (!isInside(folder, path)) throw new DocumentError(`${fileName} can't be copied.`);
        const bytes = new Uint8Array(await readFile(path));
        if (document.address === undefined) return { fileName: document.name, bytes };
        const fetched = await fetchedPages.read(document.sha256);
        const charset = fetched === null ? undefined : charsetOfContentType(fetched.page.contentType);
        const kept = { fileName: document.name, bytes, address: document.address };
        return charset === undefined ? kept : { ...kept, charset };
      }),
    );
  };

  // A crawl's items as Ingest takes them: each original as the crawl fetched it, read in the charset its server
  // declared, under the name the form showed (given its type's extension when that name lacks it), with the address
  // the form showed when the store found its content there, else the store's first. An item the store doesn't hold is
  // refused.
  const fetchedDocuments = async (items: FetchedItem[]): Promise<DroppedDocument[]> => {
    const documents: DroppedDocument[] = [];
    for (const { id, name, address: shown } of items) {
      const stored = await fetchedPages.read(id, shown);
      if (stored === null) throw new DocumentError(stringsFor(language()).server.web.notFetched(name));
      const { page, bytes } = stored;
      const fileName = documentTypeOf(name) === page.type ? name : `${name}${extensionOf(page.type)}`;
      const address = page.finalAddress;
      const charset = charsetOfContentType(page.contentType);
      documents.push(charset === undefined ? { fileName, bytes, address } : { fileName, bytes, address, charset });
    }
    return documents;
  };

  // A folder as the home lists it: the Session's list item, or what keeps it from opening.
  // A folder in the Sessions folder: a Session, a damaged one with its problem, or null for a Page set (a folder holding
  // a `page-set.json` and no Session record), which is neither.
  const listFolder = async (folder: string): Promise<SessionListItem | { problem: string } | null> => {
    // The folder's name is one the Sessions folder holds, so it stays inside it.
    if (await isPageSet(join(sessionsFolder, folder))) return null;
    if (sessionNameFormatProblem(folder, nameRules()) !== null)
      return { problem: "the folder name can't be a Session's name." };
    const records = await readRecords(sessionFolder(folder));
    if ("problem" in records) return records;
    const { session, grill, learn } = records;
    if (session.id.toLowerCase() !== folder.toLowerCase()) {
      return { problem: `${recordFile} belongs to “${session.id}”, not to this folder.` };
    }
    const started = modeSchema.options.filter((mode) => (mode === "grill" ? grill : learn) !== null);
    return {
      id: folder,
      title: session.title,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      stage: grill?.stage ?? (session.briefing === undefined ? "reading" : "briefing"),
      roundCount: grill?.rounds.length ?? 0,
      understoodCount: grill?.ideaProgress.filter(({ status }) => status === "understood").length ?? 0,
      ideaCount: session.ideas.length,
      ...(learn === null ? {} : { learnStage: learn.stage }),
      lessonsDoneCount: learn?.lessons.filter((lesson) => lesson.kind === "idea" && isLessonDone(lesson)).length ?? 0,
      modes:
        started.length > 0 ? started : session.startedWith !== undefined ? [session.startedWith] : modeSchema.options,
      ...(session.removedAt === undefined ? {} : { removedAt: session.removedAt }),
    };
  };

  // Copies a whole Session folder from elsewhere (a backup, say) into the Sessions folder, under the folder's own
  // name, which becomes its id. Claude's transcripts are kept by folder path, so each Mode's stored conversation id
  // is dropped and its next call starts a fresh conversation. Returns the new id.
  const copyIn = async (externalFolder: string): Promise<string> => {
    const looked = await lookUpFolder(externalFolder);
    if (looked === null)
      throw new InvalidFolderError("Give the folder's full path, e.g. D:\\backup\\Media granularity");
    const source = looked.path;
    if (looked.found !== "folder") throw new InvalidFolderError(`There's no folder at “${source}”.`);
    const name = basename(source);
    const rules = nameRules();
    const formatProblem = sessionNameFormatProblem(name, rules);
    if (formatProblem !== null) throw new SessionNameError(rules.folderName(name, formatProblem));
    const nameProblem = sessionNameProblem(name, await existingFolderNames(), rules);
    if (nameProblem !== null) throw new SessionNameError(nameProblem);
    const unrestorable = (problem: string): InvalidFolderError =>
      new InvalidFolderError(`That folder isn't a Session that can be restored: ${problem}`);
    const records = await readRecords(source);
    if ("problem" in records) throw unrestorable(records.problem);
    const missing = await missingDocumentFile(source, records.session);
    if (missing !== null) throw unrestorable(`${missing} is missing.`);

    const folder = sessionFolder(name);
    await mkdir(sessionsFolder, { recursive: true });
    try {
      await mkdir(folder);
    } catch (error) {
      // Another request took the name since the check above.
      if (errnoCode(error) !== "EEXIST") throw error;
      throw new SessionNameError(sessionNameProblem(name, await existingFolderNames(), rules) ?? rules.takenJustNow);
    }
    try {
      await cp(source, folder, { recursive: true });
      const { removedAt: _removedAt, ...session } = { ...records.session, id: name };
      await writeRecord(folder, session);
      let grill: GrillProgress | null = null;
      if (records.grill !== null) {
        const { sdkSessionId: _sdkSessionId, ...kept } = records.grill;
        grill = kept;
        await writeJsonAtomically(join(folder, grillFile), grillProgressSchema.parse(grill));
      }
      let learn: LearnProgress | null = null;
      if (records.learn !== null) {
        const { sdkSessionId: _sdkSessionId, ...kept } = records.learn;
        learn = kept;
        await writeJsonAtomically(join(folder, learnFile), learnProgressSchema.parse(learn));
      }
      await renderFiles(name, session, { grill, learn });
    } catch (error) {
      await rm(folder, { recursive: true, force: true });
      throw error;
    }
    return name;
  };

  return {
    sessionsFolder,
    existingFolderNames,
    read,
    readLive,

    async list() {
      const sessions: SessionListItem[] = [];
      const damagedFolders: DamagedFolder[] = [];
      for (const folder of await existingFolderNames()) {
        const listed = await listFolder(folder);
        if (listed === null) continue;
        if ("problem" in listed) damagedFolders.push({ folder, problem: listed.problem });
        else if (listed.removedAt === undefined) sessions.push(listed);
      }
      // Saved in the same millisecond, the newer Session comes first.
      sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt));
      damagedFolders.sort((a, b) => a.folder.localeCompare(b.folder));
      return { sessions, damagedFolders };
    },

    async listRemoved() {
      const removed: (SessionListItem & { removedAt: string })[] = [];
      for (const folder of await existingFolderNames()) {
        const listed = await listFolder(folder);
        if (listed !== null && !("problem" in listed) && listed.removedAt !== undefined)
          removed.push({ ...listed, removedAt: listed.removedAt });
      }
      return removed.sort((a, b) => b.removedAt.localeCompare(a.removedAt));
    },

    async remove(sessionId, { deleteFolder }) {
      const session = await read(sessionId);
      const folder = sessionFolder(sessionId);
      if (!deleteFolder) {
        // Only hidden: the record keeps everything, and updatedAt still says when the Session last changed.
        await writeRecord(folder, { ...session, removedAt: new Date().toISOString() });
        return;
      }
      // Found before the folder goes, while its path is still the Session's.
      const transcripts = await transcriptsFolder(claudeConfigDir, folder);
      await removeWithRetries(folder);
      if (transcripts !== null) await removeWithRetries(transcripts);
    },

    async copyPrefill(sessionId) {
      const session = await readLive(sessionId);
      const folder = sessionFolder(sessionId);
      // A Document's text's words, when it has a text: its extracted text, or the copy of one read as it is.
      const wordsOf = async (document: SessionDocument): Promise<number | null> => {
        const textPath = document.extractedPath ?? (readAsItIs(document.type) === "text" ? document.path : null);
        if (textPath === null) return null;
        const path = resolve(folder, textPath);
        if (!isInside(folder, path)) return null;
        const text = await orNullIfMissing(readFile(path, "utf8"));
        return text === null ? null : countWords(text);
      };
      return {
        copiedFrom: session.id,
        suggestedName: suggestCopyName(session.title, await existingFolderNames()),
        directions: session.directions,
        model: session.model,
        files: await Promise.all(
          session.files.map(async (document) => {
            const { name, sha256, address } = document;
            const words = await wordsOf(document);
            return {
              name,
              sha256,
              ...(address === undefined ? {} : { address }),
              ...(words === null ? {} : { words }),
            };
          }),
        ),
        webLinks: session.webLinks ?? [],
      };
    },

    async restore(request) {
      if ("externalFolder" in request) return copyIn(request.externalFolder);
      const { removedAt: _removedAt, ...session } = await read(request.sessionId);
      await writeRecord(sessionFolder(request.sessionId), session);
      return session.id;
    },

    sessionFolder,

    write: (session) => saveRecords(session.id, { session }),

    readGrill,

    async writeGrill(sessionId, grill) {
      await saveRecords(sessionId, { grill });
    },

    readLearn,

    async writeLearn(sessionId, learn) {
      await saveRecords(sessionId, { learn });
    },

    async readRecords(sessionId) {
      return { session: await read(sessionId), grill: await readGrill(sessionId), learn: await readLearn(sessionId) };
    },

    writeRecords: saveRecords,

    async writeFiles(sessionId) {
      const session = await readLive(sessionId);
      const folder = sessionFolder(sessionId);
      await writeGlossaryFile(folder, session);
      await renderFiles(sessionId, session, { grill: await readGrill(sessionId), learn: await readLearn(sessionId) });
    },

    async renderFilesInLanguage(sessionId) {
      const session = await readLive(sessionId);
      if ((await renderedIn(sessionFolder(sessionId))) !== language()) await renderFiles(sessionId, session, {});
    },

    async deleteLearnFolder(sessionId) {
      await read(sessionId);
      await removeWithRetries(join(sessionFolder(sessionId), learnFolder));
    },

    async readLearnFile(sessionId, path) {
      await readLive(sessionId);
      const folder = resolve(sessionFolder(sessionId), learnFolder);
      const file = resolve(folder, path);
      const contentType = /\.html$/i.test(file)
        ? "text/html; charset=utf-8"
        : /\.css$/i.test(file)
          ? "text/css; charset=utf-8"
          : null;
      if (contentType === null || !isInside(folder, file)) throw new DocumentNotFoundError();
      const bytes = await orNullIfMissing(readFile(file));
      if (bytes === null) throw new DocumentNotFoundError();
      return { bytes, contentType };
    },

    async readDocsFile(sessionId, path) {
      await readLive(sessionId);
      const folder = resolve(sessionFolder(sessionId), "docs");
      const file = resolve(folder, path);
      if (!isInside(folder, file)) throw new DocumentNotFoundError();
      const bytes = await orNullIfMissing(readFile(file));
      if (bytes === null) throw new DocumentNotFoundError();
      if (/\.pdf$/i.test(file)) return { bytes, contentType: "application/pdf" };
      if (/\.(md|txt)$/i.test(file)) return { bytes, contentType: "text/plain; charset=utf-8" };
      return { bytes, contentType: "application/octet-stream", downloadName: basename(file) };
    },

    async readDocument(sessionId, fileName, view) {
      const session = await readLive(sessionId);
      const document = session.files.find((candidate) => candidate.name === fileName);
      const relativePath = document === undefined ? undefined : viewPath(document, view);
      if (document === undefined || relativePath === undefined) throw new DocumentNotFoundError();
      const folder = sessionFolder(sessionId);
      const path = resolve(folder, relativePath);
      if (!isInside(folder, path)) throw new DocumentNotFoundError();
      const bytes = await readFile(path);
      // The pdf view is always a PDF: the copy itself, or a Word or PowerPoint Document's PDF export.
      if (view === "pdf" || (view === "original" && readAsItIs(document.type) === "pdf")) {
        return { bytes, contentType: "application/pdf" };
      }
      if (view === "original" && isConverted(document.type)) {
        return { bytes, contentType: "application/octet-stream", downloadName: document.name };
      }
      return { bytes, contentType: "text/plain; charset=utf-8" };
    },

    async readDocumentTexts(sessionId) {
      const session = await read(sessionId);
      const folder = sessionFolder(sessionId);
      const texts = new Map<string, string>();
      for (const { name, type, path, sha256, extractedPath } of session.files) {
        texts.set(name, "");
        const readAs = readAsItIs(type);
        const textPath = extractedPath ?? (readAs === null ? undefined : path);
        if (textPath === undefined) continue;
        const resolved = resolve(folder, textPath);
        if (!isInside(folder, resolved)) continue;
        const text =
          readAs === "pdf"
            ? await pdfTexts.textOf(sha256, () => readListedContent(resolved, sha256))
            : await orNullIfMissing(readFile(resolved, "utf8"));
        if (text !== null) texts.set(name, text);
      }
      return texts;
    },

    async deleteTranscript(sessionId, sdkSessionId) {
      // The id comes from a record on disk: one that isn't a plain name could reach outside the projects folder.
      if (!/^[A-Za-z0-9_-]+$/.test(sdkSessionId)) return;
      const folder = await transcriptsFolder(claudeConfigDir, sessionFolder(sessionId));
      if (folder === null) return;
      for (const path of [join(folder, `${sdkSessionId}.jsonl`), join(folder, sdkSessionId)]) {
        await removeWithRetries(path);
      }
    },

    async create(input) {
      // Everything is checked before anything is written, so a rejected Session leaves no trace.
      if (input.copiedFrom === undefined && input.keptFileNames.length > 0) {
        throw new DocumentError("Kept documents need the Session they were copied from.");
      }
      const rules = nameRules();
      const nameProblem = sessionNameProblem(input.name, await existingFolderNames(), rules);
      if (nameProblem !== null) throw new SessionNameError(nameProblem);
      // As when the Directions are edited later (`setDirections`).
      if (input.directions.trim().length > maxDirectionsLength) {
        throw new SessionRuleError(stringsFor(language()).home.form.directionsTooLong(maxDirectionsLength));
      }
      const folder = sessionFolder(input.name);
      const original = input.copiedFrom === undefined ? null : await readLive(input.copiedFrom);
      const kept = original === null ? [] : await keptDocuments(original, input.keptFileNames);
      const fetched = await fetchedDocuments(input.fetchedItems);
      // Kept and fetched Documents go through Ingest like dropped ones, so the batch checks and the conversion cache
      // apply.
      const batch = await ingest.prepare([...kept, ...input.documents, ...fetched]);
      const now = new Date().toISOString();
      const session = sessionSchema.parse({
        id: input.name,
        title: input.name,
        createdAt: now,
        updatedAt: now,
        model: input.model,
        directions: input.directions,
        ...(original === null ? {} : { copiedFrom: original.id }),
        startedWith: input.startedWith,
        files: batch.documents,
        ...(input.webLinks.length === 0 ? {} : { webLinks: input.webLinks }),
      });

      await mkdir(sessionsFolder, { recursive: true });
      try {
        await mkdir(folder);
      } catch (error) {
        // Another request took the name since the check above: check again to name the folder now in the way.
        if (errnoCode(error) !== "EEXIST") throw error;
        throw new SessionNameError(
          sessionNameProblem(input.name, await existingFolderNames(), rules) ?? rules.takenJustNow,
        );
      }
      try {
        await batch.writeInto(folder);
        await writeRecord(folder, session);
      } catch (error) {
        await rm(folder, { recursive: true, force: true });
        throw error;
      }
      return session;
    },
  };
}

// A type read as it is needs no conversion: the copy itself is its text or its PDF. Any other type is viewed only
// through its extracted text and PDF export.
function viewPath(document: SessionDocument, view: DocumentView): string | undefined {
  if (view === "original") return document.path;
  const copyView = readAsItIs(document.type);
  if (view === "text") return document.extractedPath ?? (copyView === "text" ? document.path : undefined);
  return document.pdfExportPath ?? (copyView === "pdf" ? document.path : undefined);
}

// Claude keeps a working directory's transcripts in `<config>/projects/<the path with every character other than a
// letter or digit made "-">`. Its case can differ from the path's (a lowercase drive letter, say), so the folder is
// matched case-insensitively. Null when Claude has none for it.
async function transcriptsFolder(claudeConfigDir: string, workingDirectory: string): Promise<string | null> {
  const projects = join(claudeConfigDir, "projects");
  const name = workingDirectory.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
  const entries = (await orNullIfMissing(readdir(projects))) ?? [];
  const found = entries.find((entry) => entry.toLowerCase() === name);
  return found === undefined ? null : join(projects, found);
}

// A Session folder's records, anywhere on disk, or the first thing that keeps them from being used.
async function readRecords(
  folder: string,
): Promise<{ session: Session; grill: GrillProgress | null; learn: LearnProgress | null } | { problem: string }> {
  let recordText: string | null;
  let grillText: string | null;
  let learnText: string | null;
  try {
    recordText = await readIfThere(join(folder, recordFile));
    grillText = await readIfThere(join(folder, grillFile));
    learnText = await readIfThere(join(folder, learnFile));
  } catch (error) {
    return { problem: `its files can't be read (${errnoCode(error) ?? "unknown error"}).` };
  }
  if (recordText === null) return { problem: `${recordFile} is missing.` };
  const record = listedRecord(sessionSchema, recordText, recordFile);
  if ("problem" in record) return record;
  const grill = grillText === null ? null : listedRecord(grillProgressSchema, grillText, "grill/grill.json");
  if (grill !== null && "problem" in grill) return grill;
  const learn = learnText === null ? null : listedRecord(learnProgressSchema, learnText, "learn/learn.json");
  if (learn !== null && "problem" in learn) return learn;
  return { session: record.data, grill: grill?.data ?? null, learn: learn?.data ?? null };
}

// A Page set's folder: one holding a `page-set.json` and no Session record.
async function isPageSet(folder: string): Promise<boolean> {
  const index = await stat(join(folder, pageSetIndexFile)).catch(() => null);
  if (index?.isFile() !== true) return false;
  return (await stat(join(folder, recordFile)).catch(() => null)) === null;
}

// The first of a Session record's Document files that is missing from its folder, or lies outside it.
async function missingDocumentFile(folder: string, session: Session): Promise<string | null> {
  const paths = session.files.flatMap(({ path, extractedPath, pdfExportPath }) =>
    [path, extractedPath, pdfExportPath].filter((candidate) => candidate !== undefined),
  );
  for (const path of paths) {
    const resolved = resolve(folder, path);
    if (!isInside(folder, resolved)) return path;
    const found = await stat(resolved).catch(() => null);
    if (found === null || !found.isFile()) return path;
  }
  return null;
}

// The file's bytes, when they are the content the Session lists, so a changed copy is never cached under its hash.
async function readListedContent(path: string, sha256: string): Promise<Uint8Array> {
  const bytes = new Uint8Array(await readFile(path));
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error(`${path} has changed.`);
  return bytes;
}

// A damaged record is the server's problem, not a bad request.
function parseRecord<T>(schema: z.ZodType<T>, text: string, what: string): T {
  const parsed = checkRecord(schema, text);
  if (parsed.notJson) throw new Error(`${what} is damaged: it isn't JSON.`);
  if (!parsed.result.success) throw new Error(`${what} is damaged: ${parsed.result.error.message}`);
  return parsed.result.data;
}

type CheckedRecord<T> = { notJson: true } | { notJson: false; result: z.ZodSafeParseResult<T> };

function checkRecord<T>(schema: z.ZodType<T>, text: string): CheckedRecord<T> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { notJson: true };
  }
  return { notJson: false, result: schema.safeParse(json) };
}

// What the home says about a record file that can't be used: `<file> isn't JSON.`, or the first thing wrong in it.
function listedRecord<T>(schema: z.ZodType<T>, text: string, file: string): { data: T } | { problem: string } {
  const parsed = checkRecord(schema, text);
  if (parsed.notJson) return { problem: `${file} isn't JSON.` };
  if (parsed.result.success) return { data: parsed.result.data };
  const [issue] = parsed.result.error.issues;
  const where = issue === undefined || issue.path.length === 0 ? "" : `${issue.path.join(".")}: `;
  return { problem: `${file} doesn't fit the Session's records (${where}${issue?.message ?? "unknown problem"}).` };
}

// A record file's text, or null when the file isn't there.
function readIfThere(path: string): Promise<string | null> {
  return orNullIfMissing(readFile(path, "utf8"));
}
