// The API client: every response is checked against the shared schemas; a non-2xx response throws ApiError.
import type { z } from "zod";
import {
  apiErrorSchema,
  copyPrefillSchema,
  crawlViewSchema,
  documentChecksSchema,
  homeDataSchema,
  modelsUpdatedSchema,
  pageSetOpenedSchema,
  pageSetSavedSchema,
  pickedFolderSchema,
  removedSessionsSchema,
  sessionsFoldersSchema,
  sessionViewSchema,
  settingsSchema,
  type CopyPrefill,
  type CrawlRequest,
  type CrawlView,
  type DocumentCheck,
  type DocumentCheckRequest,
  type DocumentView,
  type HomeData,
  type ModelsUpdated,
  type PageSetOpened,
  type PageSetSave,
  type PageSetSaved,
  type RestoreRequest,
  type SessionCommand,
  type SessionListItem,
  type SessionsFolderChange,
  type SessionsFolders,
  type SessionView,
  type Settings,
  type SettingsChange,
} from "../../shared/schemas";

export class ApiError extends Error {}

// What a failed request shows: the API's own message, or `unreachable` when no answer came, in the current Language.
// Components use `useProblemOf()` (language.tsx) for the usual "The server didn't respond.".
export function problemOf(error: unknown, unreachable: string): string {
  return error instanceof ApiError ? error.message : unreachable;
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) throw await failure(response);
  return schema.parse(await response.json());
}

async function failure(response: Response): Promise<ApiError> {
  const body = apiErrorSchema.safeParse(await response.json().catch(() => null));
  return new ApiError(body.success ? body.data.error : `Request failed (${response.status}).`);
}

const sessionPath = (sessionId: string): string => `/api/sessions/${encodeURIComponent(sessionId)}`;

export function fetchHomeData(): Promise<HomeData> {
  return request("/api/sessions", homeDataSchema);
}

// Adds, opens or forgets a Sessions folder; a refusal throws ApiError with the server's message.
export function changeSessionsFolders(change: SessionsFolderChange): Promise<SessionsFolders> {
  return request("/api/sessions-folders", sessionsFoldersSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
}

export function fetchSettings(): Promise<Settings> {
  return request("/api/settings", settingsSchema);
}

// Saves the Settings changed and answers them all; a refusal throws ApiError with the server's message.
export function saveSettings(change: SettingsChange): Promise<Settings> {
  return request("/api/settings", settingsSchema, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
}

// "Update models": the server fetches the Model list from the Claude login and answers the Settings on it, with a
// notice when the saved Model was switched; a failure throws ApiError with why.
export function updateModels(): Promise<ModelsUpdated> {
  return request("/api/settings/models", modelsUpdatedSchema, { method: "POST" });
}

// Opens the Windows folder picker on the server's desktop: the chosen folder, or null when cancelled.
export async function browseForFolder(): Promise<string | null> {
  return (await request("/api/sessions-folders/browse", pickedFolderSchema, { method: "POST" })).folder;
}

// Multipart: the dropped files under "files", plus the form's fields.
export function createSession(form: FormData): Promise<SessionView> {
  return request("/api/sessions", sessionViewSchema, { method: "POST", body: form });
}

// Per dropped file, whether it is read as it is, already converted or still to convert, and any problem with it.
export async function checkDocuments(files: DocumentCheckRequest["files"]): Promise<DocumentCheck[]> {
  const checked = await request("/api/documents/check", documentChecksSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files } satisfies DocumentCheckRequest),
  });
  return checked.files;
}

// Starts crawling a Web link; a link that can't be crawled throws ApiError with the server's explanation.
export function startCrawl(crawl: CrawlRequest): Promise<CrawlView> {
  return request("/api/crawls", crawlViewSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(crawl),
  });
}

// The crawl's events stream: its view now, then at each change, ending with how it ended.
export function crawlEventsPath(crawlId: string): string {
  return `/api/crawls/${encodeURIComponent(crawlId)}/events`;
}

// Stops a crawl, keeping what it found; returns how it ended.
export function cancelCrawl(crawlId: string): Promise<CrawlView> {
  return request(`/api/crawls/${encodeURIComponent(crawlId)}/cancel`, crawlViewSchema, { method: "POST" });
}

// Saves found items to a Page set; a folder the server won't use throws ApiError with its reason.
export function savePageSet(save: PageSetSave): Promise<PageSetSaved> {
  return request("/api/page-sets/save", pageSetSavedSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(save),
  });
}

// Opens a Page set to add its pages to the new-Session form; a folder that isn't one throws ApiError with its reason.
export function openPageSet(folder: string): Promise<PageSetOpened> {
  return request("/api/page-sets/open", pageSetOpenedSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ folder }),
  });
}

// Opens the Windows folder picker for a Page set's folder: the chosen folder, or null when cancelled.
export async function browseForPageSetFolder(): Promise<string | null> {
  return (await request("/api/page-sets/browse", pickedFolderSchema, { method: "POST" })).folder;
}

// Opens a Page set's folder in Explorer.
export async function revealPageSet(folder: string): Promise<void> {
  const response = await fetch("/api/page-sets/reveal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ folder }),
  });
  if (!response.ok) throw await failure(response);
}

// Deletes a Session: hidden from the lists (restorable), or with `deleteFolder` its folder and Claude conversation too.
export async function deleteSession(sessionId: string, deleteFolder: boolean): Promise<void> {
  const response = await fetch(`${sessionPath(sessionId)}?deleteFolder=${deleteFolder}`, { method: "DELETE" });
  if (!response.ok) throw await failure(response);
}

export async function fetchRemovedSessions(): Promise<SessionListItem[]> {
  return (await request("/api/removed-sessions", removedSessionsSchema)).sessions;
}

// Brings a removed Session back, or copies a Session folder in from elsewhere; returns the restored Session's view.
export function restoreSession(restore: RestoreRequest): Promise<SessionView> {
  return request("/api/restore", sessionViewSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(restore),
  });
}

// What the new-Session form is filled with to copy this Session.
export function fetchCopyPrefill(sessionId: string): Promise<CopyPrefill> {
  return request(`${sessionPath(sessionId)}/copy-prefill`, copyPrefillSchema);
}

export function fetchSessionView(sessionId: string): Promise<SessionView> {
  return request(sessionPath(sessionId), sessionViewSchema);
}

// Returns the view once the command has run; a failed Claude call arrives as `view.error`, not as a throw.
export function sendCommand(sessionId: string, command: SessionCommand): Promise<SessionView> {
  return request(`${sessionPath(sessionId)}/commands`, sessionViewSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(command),
  });
}

export function sessionEventsPath(sessionId: string): string {
  return `${sessionPath(sessionId)}/events`;
}

// A saved Learn file, by its path in `learn/`. Each folder stays a real path segment, so the page's relative links
// (to other Lessons, its stylesheet and the Documents) resolve.
export function learnFilePath(sessionId: string, path: string): string {
  return `${sessionPath(sessionId)}/learn/${path.split("/").map(encodeURIComponent).join("/")}`;
}

// A Document as the source viewer opens it: the copy as dropped, its text, or its PDF.
export function documentPath(sessionId: string, fileName: string, as: DocumentView): string {
  return `${sessionPath(sessionId)}/documents/${encodeURIComponent(fileName)}?as=${as}`;
}

export async function fetchDocumentText(sessionId: string, fileName: string): Promise<string> {
  const response = await fetch(documentPath(sessionId, fileName, "text"));
  if (!response.ok) throw await failure(response);
  return response.text();
}
