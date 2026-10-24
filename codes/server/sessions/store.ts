// SessionStore: the only module touching Session folders. Every record read or written is checked against the
// shared schema, every write is atomic (temp file, then rename) and every path stays inside the Sessions folder.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { documentTypeOf, unsupportedTypeProblem } from "../../shared/fileTypes";
import {
  sessionSchema,
  type DocumentView,
  type Mode,
  type Model,
  type Session,
  type SessionDocument,
} from "../../shared/schemas";
import { isWindowsReservedName, sessionNameFormatProblem, sessionNameProblem } from "../../shared/sessionName";
import { DocumentError, DocumentNotFoundError, SessionNameError, SessionNotFoundError } from "../errors";

export type DroppedDocument = { fileName: string; bytes: Uint8Array };

export type NewSession = {
  name: string;
  directions: string;
  model: Model;
  startedWith: Mode;
  documents: DroppedDocument[];
};

export type SessionStore = {
  readonly sessionsFolder: string;
  // Every folder in the Sessions folder: no new Session may take one of these names.
  existingFolderNames(): Promise<string[]>;
  create(input: NewSession): Promise<Session>;
  read(sessionId: string): Promise<Session>;
  // A Document as the source viewer opens it, found by its name in the Session record, never by a path from a
  // request. Only PDF or plain text, so no Document ever runs as a web page.
  readDocument(sessionId: string, fileName: string, view: DocumentView): Promise<DocumentContent>;
};

export type DocumentContent = {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: "application/pdf" | "text/plain; charset=utf-8";
};

const recordFile = "session.json";

export function createSessionStore(sessionsFolder: string): SessionStore {
  // A Session id must be a valid name naming a folder directly inside the Sessions folder; anything else is unknown.
  const sessionFolder = (sessionId: string): string => {
    if (sessionNameFormatProblem(sessionId) !== null) throw new SessionNotFoundError();
    return resolve(sessionsFolder, sessionId);
  };

  const existingFolderNames = async (): Promise<string[]> => {
    try {
      const entries = await readdir(sessionsFolder, { withFileTypes: true });
      return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  };

  const read = async (sessionId: string): Promise<Session> => {
    let text: string;
    try {
      text = await readFile(join(sessionFolder(sessionId), recordFile), "utf8");
    } catch {
      throw new SessionNotFoundError();
    }
    // A damaged record is the server's problem, not a bad request.
    const parsed = sessionSchema.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error(`The Session record of “${sessionId}” is damaged: ${parsed.error.message}`);
    return parsed.data;
  };

  return {
    sessionsFolder,
    existingFolderNames,
    read,

    async readDocument(sessionId, fileName, view) {
      const session = await read(sessionId);
      const document = session.files.find((candidate) => candidate.name === fileName);
      const relativePath = document === undefined ? undefined : viewPath(document, view);
      if (document === undefined || relativePath === undefined) throw new DocumentNotFoundError();
      const folder = sessionFolder(sessionId);
      const path = resolve(folder, relativePath);
      // The record is data on disk too: a path in it must still land inside the Session folder.
      if (!path.startsWith(folder + sep)) throw new DocumentNotFoundError();
      const isPdf = document.type === "pdf" && view !== "text";
      return { bytes: await readFile(path), contentType: isPdf ? "application/pdf" : "text/plain; charset=utf-8" };
    },

    async create(input) {
      // Everything is checked before anything is written, so a rejected Session leaves no trace.
      const nameProblem = sessionNameProblem(input.name, await existingFolderNames());
      if (nameProblem !== null) throw new SessionNameError(nameProblem);
      const folder = sessionFolder(input.name);
      const copies = planDocumentCopies(input.documents);
      const now = new Date().toISOString();
      const session = sessionSchema.parse({
        id: input.name,
        title: input.name,
        createdAt: now,
        updatedAt: now,
        model: input.model,
        directions: input.directions,
        startedWith: input.startedWith,
        files: copies.map((copy) => copy.document),
      });

      await mkdir(sessionsFolder, { recursive: true });
      try {
        await mkdir(folder);
      } catch (error) {
        // Another request took the name since the check above: check again to name the folder now in the way.
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        throw new SessionNameError(
          sessionNameProblem(input.name, await existingFolderNames()) ?? "That name is taken.",
        );
      }
      try {
        await mkdir(join(folder, "docs"));
        for (const copy of copies) await writeFile(join(folder, copy.document.path), copy.bytes);
        await writeJsonAtomically(join(folder, recordFile), session);
      } catch (error) {
        await rm(folder, { recursive: true, force: true });
        throw error;
      }
      return session;
    },
  };
}

// PDF, TXT and MD need no conversion: the copy itself is their text or their PDF.
function viewPath(document: SessionDocument, view: DocumentView): string | undefined {
  if (view === "original") return document.path;
  if (view === "text") return document.extractedPath ?? (document.type === "pdf" ? undefined : document.path);
  return document.pdfExportPath ?? (document.type === "pdf" ? document.path : undefined);
}

type DocumentCopy = { document: SessionDocument; bytes: Uint8Array };

// Names and checks the copies of a dropped batch. One unsupported, empty or duplicate file rejects the whole batch.
function planDocumentCopies(dropped: DroppedDocument[]): DocumentCopy[] {
  if (dropped.length === 0) throw new DocumentError("Add at least one document.");
  const usedNames = new Set<string>();
  const nameByHash = new Map<string, string>();
  return dropped.map(({ fileName, bytes }) => {
    const safeName = safeDocumentName(fileName);
    const type = documentTypeOf(safeName);
    if (type === null) throw new DocumentError(`${safeName} can't be used: ${unsupportedTypeProblem}.`);
    if (bytes.length === 0) throw new DocumentError(`${safeName} is empty.`);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const sameContent = nameByHash.get(sha256);
    if (sameContent !== undefined) throw new DocumentError(`${safeName} has the same content as ${sameContent}.`);
    nameByHash.set(sha256, safeName);
    const name = unusedName(safeName, usedNames);
    usedNames.add(name.toLowerCase());
    return { document: { name, type, path: `docs/${name}`, sha256 }, bytes };
  });
}

// The base name only, without characters Windows forbids, trailing dots or spaces, or a reserved device name.
function safeDocumentName(fileName: string): string {
  const name = (fileName.split(/[\\/]/).pop() ?? "")
    // eslint-disable-next-line no-control-regex -- control characters are exactly what must go
    .replace(/[\u0000-\u001f<>:"|?*]/g, "_")
    .replace(/[ .]+$/, "");
  if (name === "") return "_";
  return isWindowsReservedName(name) ? `_${name}` : name;
}

// `name (2).ext`, `name (3).ext`… when the name is already used (case-insensitively, as Windows compares).
function unusedName(name: string, usedNames: ReadonlySet<string>): string {
  const dot = name.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let copy = 1; ; copy++) {
    const candidate = copy === 1 ? name : `${stem} (${copy})${extension}`;
    if (!usedNames.has(candidate.toLowerCase())) return candidate;
  }
}

async function writeJsonAtomically(path: string, value: unknown): Promise<void> {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`);
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}
