// The in-process API test harness: the app on temp folders and a temp settings file, with the scripted ClaudeRunner,
// the fake Office exporter, the fake site (a fake WebFetcher, the Crawler pausing 0 ms), the fake browser (a fake
// PageRenderer), the fake Notion page data (a fake NotionPages), the fake folder picker and the fake folder opener. Those sit outside the app, so they survive
// restart() like the folders do.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
  ChoiceParts,
  Effort,
  FetchedItem,
  Language,
  Mode,
  ModelInfo,
  QuestionFormat,
  WebLink,
} from "../../shared/schemas";
import type { SessionRecords } from "../../shared/translations";
import { createApp, type App, type AppFolders } from "../app";
import { fakeClaudeScript } from "../claude/fakeClaudeScript";
import type { ClaudeStep, StepRequest } from "../claude/runner";
import {
  createScriptedRunner,
  type ClaudeScript,
  fakeModelList,
  type CompactScript,
  type ModelsScript,
  type ScriptedRunner,
} from "../claude/scriptedRunner";
import { createFakeFolderOpener, type FakeFolderOpener } from "../folderOpener";
import { createFakeOfficePdfExporter, type FakeOfficePdfExporter } from "../ingest/officePdfExporter";
import { createFakeFolderPicker, sessionsFolderLock, type FakeFolderPicker } from "../settings/sessionsFolders";
import { createFakeNotionPages, type FakeNotionPages } from "../web/fakeNotionPages";
import { createFakePageRenderer, type FakePageRenderer } from "../web/fakePageRenderer";
import { createFakeSiteFetcher, type FakeSiteFetcher } from "../web/fakeSiteFetcher";

type StepReply<S extends ClaudeStep> = (request: StepRequest<S>) => unknown;

export type TestApp = {
  request(path: string, init?: RequestInit): Promise<Response>;
  runner: ScriptedRunner;
  exporter: FakeOfficePdfExporter;
  // The fake WebFetcher: set `web.site.pages[address]` to what the fake site answers; `web.requests` lists what was
  // fetched.
  web: FakeSiteFetcher;
  // The fake PageRenderer: set `browser.pages[address]` to the page as rendered, or `browser.unavailable` when no
  // browser is found; `browser.renders` lists what was rendered.
  browser: FakePageRenderer;
  // The fake NotionPages: set `notion.pages[address]` to a Notion site's page as read from its page data (an address
  // not listed is unsupported, so rendered); `notion.reads` lists what was read.
  notion: FakeNotionPages;
  // Stands in for the Windows folder picker: set `next` to what the learner chooses.
  folderPicker: FakeFolderPicker;
  // Stands in for Explorer: `opened` lists the folders it was asked to open.
  folderOpener: FakeFolderOpener;
  folders: AppFolders;
  // Replaces a step's default reply (fake Claude's) for the rest of the test.
  setReply<S extends ClaudeStep>(step: S, reply: StepReply<S>): void;
  // Replaces what /compact does (by default it keeps the conversation id) for the rest of the test.
  setCompact(compact: CompactScript): void;
  // Replaces what listing the models gives (by default `fakeModelList`, scriptedRunner.ts) for the rest of the test.
  setModels(models: ModelsScript): void;
  // Resolves once every command queued for the Session has finished.
  whenIdle(sessionId: string): Promise<void>;
  // Changes a Session's records through the store, which saves them and renders their files as after a command: how
  // a test puts hand-made Translations into them (see `withTranslation` in shared/translations.ts).
  changeRecords(sessionId: string, change: (records: SessionRecords) => SessionRecords): Promise<void>;
  // A new app on the same folders, as after closing and reopening the app.
  restart(): void;
  cleanup(): Promise<void>;
};

// `env` stands in for the environment the app starts in, such as SESSIONS_DIR.
export type TestAppOptions = { webRoot?: string; env?: Record<string, string | undefined> };

export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const root = mkdtempSync(join(tmpdir(), "grill-test-"));
  const folders: AppFolders = {
    sessionsFolder: join(root, "sessions"),
    cacheDir: join(root, "cache"),
    settingsFile: join(root, "settings.json"),
    claudeConfigDir: join(root, "claude"),
  };
  for (const folder of [folders.sessionsFolder, folders.cacheDir, folders.claudeConfigDir]) mkdirSync(folder);

  const replies = new Map<ClaudeStep, ClaudeScript>();
  let compact: CompactScript = () => {};
  let models: ModelsScript = () => fakeModelList;
  const runner = createScriptedRunner(
    (request) => (replies.get(request.step) ?? fakeClaudeScript)(request),
    (request) => compact(request),
    () => models(),
  );
  const exporter = createFakeOfficePdfExporter();
  const web = createFakeSiteFetcher();
  const browser = createFakePageRenderer();
  const notion = createFakeNotionPages();
  const folderPicker = createFakeFolderPicker();
  const folderOpener = createFakeFolderOpener();
  const build = (): App =>
    createApp({
      folders,
      runner,
      exporter,
      webFetcher: web,
      pageRenderer: browser,
      notionPages: notion,
      crawlPauseMs: 0,
      folderPicker,
      folderOpener,
      sessionsFolderLock: sessionsFolderLock(options.env ?? {}),
      webRoot: options.webRoot,
    });
  let app = build();

  return {
    request: async (path, init) => app.hono.request(path, init),
    runner,
    exporter,
    web,
    browser,
    notion,
    folderPicker,
    folderOpener,
    folders,
    setReply(step, reply) {
      replies.set(step, reply as ClaudeScript);
    },
    setCompact(script) {
      compact = script;
    },
    setModels(script) {
      models = script;
    },
    whenIdle: (sessionId) => app.service.whenIdle(sessionId),
    async changeRecords(sessionId, change) {
      const { store } = app;
      await store.writeRecords(sessionId, change(await store.readRecords(sessionId)));
    },
    restart() {
      app = build();
    },
    async cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

export type DroppedFile = { name: string; content: string | Uint8Array<ArrayBuffer> };
export type NewSessionForm = {
  name: string;
  directions?: string;
  files: DroppedFile[];
  // A Copy: the original Session, and the names of its Documents the copy keeps.
  copiedFrom?: string;
  keptFileNames?: string[];
  // Items a crawl found, by their id, with the name the form showed; and the Web links given.
  fetchedItems?: FetchedItem[];
  webLinks?: WebLink[];
  // The Mode the form is on: it writes the Briefing. Grill by default.
  startWith?: Mode;
};

// Posts the new-Session form as the web app does: multipart, with the dropped files under "files", a Copy's kept
// Documents under "keptFileNames", each fetched item as JSON under "fetchedItems" and each Web link, with its Reach, as
// JSON under "webLinks".
export function postSession(
  app: TestApp,
  {
    name,
    directions = "",
    files,
    copiedFrom,
    keptFileNames = [],
    fetchedItems = [],
    webLinks = [],
    startWith = "grill",
  }: NewSessionForm,
): Promise<Response> {
  const form = new FormData();
  for (const file of files) form.append("files", new File([file.content], file.name));
  for (const keptName of keptFileNames) form.append("keptFileNames", keptName);
  for (const item of fetchedItems) form.append("fetchedItems", JSON.stringify(item));
  for (const link of webLinks) form.append("webLinks", JSON.stringify(link));
  form.append("name", name);
  form.append("directions", directions);
  form.append("startWith", startWith);
  if (copiedFrom !== undefined) form.append("copiedFrom", copiedFrom);
  return app.request("/api/sessions", { method: "POST", body: form });
}

// Crawls a Web link as the form does, following its events to how it ended. `request` adds to the crawl request (its
// Reach, say).
export async function crawlToEnd(
  app: TestApp,
  url: string,
  request: Record<string, unknown> = {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- views are checked field by field
): Promise<any> {
  const response = await app.request("/api/crawls", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, ...request }),
  });
  if (response.status !== 201) throw new Error(`The crawl wasn't started (${response.status}).`);
  const { id } = await response.json();
  const events = readEvents(await app.request(`/api/crawls/${id}/events`));
  let view = await events.next();
  while (view.state === "running") view = await events.next();
  await events.close();
  return view;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views are checked field by field
export async function readView(app: TestApp, sessionId: string): Promise<any> {
  return (await app.request(`/api/sessions/${encodeURIComponent(sessionId)}`)).json();
}

export function sendCommand(app: TestApp, sessionId: string, command: unknown): Promise<Response> {
  return app.request(`/api/sessions/${encodeURIComponent(sessionId)}/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(command),
  });
}

// Answers every question of a Lesson's Quiz, however many it has: a single one with its first choice, a multiple one
// with its first two.
export async function answerEveryQuestion(app: TestApp, sessionId: string, lessonNumber: number): Promise<void> {
  const { learn } = await readView(app, sessionId);
  const lesson = learn.lessons.find(({ number }: { number: number }) => number === lessonNumber);
  for (const [questionIndex, { kind }] of lesson.quiz.entries()) {
    const chosenIndexes = kind === "single" ? [0] : [0, 1];
    await sendCommand(app, sessionId, { type: "answerQuiz", lessonNumber, questionIndex, chosenIndexes });
    await app.whenIdle(sessionId);
  }
}

// Makes a saved Round's open Question a choice Question with these parts, as stored (the options already in the
// order they are shown): how a test puts one in front of the learner without building a Round.
export function makeChoiceQuestion(
  app: TestApp,
  sessionId: string,
  questionId: string,
  parts: ChoiceParts,
): Promise<void> {
  return app.changeRecords(sessionId, (records) => ({
    ...records,
    grill: records.grill && {
      ...records.grill,
      rounds: records.grill.rounds.map((round) => ({
        ...round,
        questions: round.questions.map((question) =>
          question.id === questionId ? { ...question, ...parts } : question,
        ),
      })),
    },
  }));
}

// Saves the Language Setting as the Settings page does.
export function setLanguage(app: TestApp, language: Language): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ language }),
  });
}

// Saves the Quiz length Setting as the Settings page does.
export function setQuizLength(app: TestApp, quizLength: number): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quizLength }),
  });
}

// Saves the Grill question formats Setting as the Settings page does.
export function setGrillFormats(app: TestApp, grillFormats: QuestionFormat[]): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ grillFormats }),
  });
}

// Saves the Model and Effort Settings, either or both, as the Settings page does.
export function setModel(app: TestApp, change: { model?: string; effort?: Effort }): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
}

// Presses "Update models" as the Settings page does.
export function updateModels(app: TestApp): Promise<Response> {
  return app.request("/api/settings/models", { method: "POST" });
}

// A Model list with an alias default row, Sonnet 5.5 (low to high), Fable 5.2 (low and max) and a Haiku without effort.
export const testModelList: ModelInfo[] = [
  {
    value: "default",
    displayName: "Default (recommended)",
    description: "Opus 5.5 for most work",
    resolvedModel: "claude-opus-5-5",
    supportsEffort: true,
    supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
  },
  {
    value: "claude-sonnet-5-5",
    displayName: "Sonnet 5.5",
    description: "Fast and capable",
    supportsEffort: true,
    supportedEffortLevels: ["low", "medium", "high"],
  },
  {
    value: "claude-fable-5-2",
    displayName: "Fable 5.2",
    description: "Stories",
    supportsEffort: true,
    supportedEffortLevels: ["low", "max"],
  },
  {
    value: "claude-haiku-5",
    displayName: "Haiku 5",
    description: "Quickest",
    supportsEffort: false,
    supportedEffortLevels: [],
  },
];

// Puts a Model list into settings.json, keeping its other keys, and restarts the app on it: as if "Update models"
// had saved it at `updatedAt`.
export function saveModelList(
  app: TestApp,
  models: ModelInfo[] = testModelList,
  updatedAt = "2026-11-20T09:30:00.000Z",
): void {
  const file = app.folders.settingsFile;
  const saved: unknown = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  writeFileSync(file, JSON.stringify({ ...(saved as object), modelList: { updatedAt, models } }));
  app.restart();
}

// Claude's projects folder for a working directory inside the harness's temp folder. Claude names it after the path
// with every character other than a letter or digit made "-", so `tail` is the rest of the path spelled that way:
// "-sessions-Water-cycle" for `sessions\Water cycle`. Claude may write it in another case (a lowercase drive letter),
// as Windows doesn't mind.
export function claudeProjectsFolder(app: TestApp, tail: string): string {
  const tempFolder = dirname(app.folders.sessionsFolder).replace(/[^a-zA-Z0-9]/g, "-");
  return join(app.folders.claudeConfigDir, "projects", `${tempFolder}${tail}`.toLowerCase());
}

// Writes a transcript for each Claude conversation into a projects folder: `<id>.jsonl` and an `<id>/` folder beside
// it, as Claude keeps them.
export function writeTranscripts(projectsFolder: string, conversationIds: string[]): void {
  for (const id of conversationIds) {
    mkdirSync(join(projectsFolder, id), { recursive: true });
    writeFileSync(join(projectsFolder, `${id}.jsonl`), "{}\n");
    writeFileSync(join(projectsFolder, id, "subagent.jsonl"), "{}\n");
  }
}

// What the lesson, review lesson and rewrite prompts say of Visuals (ADR 0007), line by line.
export const lessonVisualLines = [
  "Visuals: give a section or the example a visual only where it makes the idea clearer than words can (a comparison, numbers that change or compare, a process or cycle), at most one each, shown after its text. Most sections need none.",
  "- table: columns (2 to 8 header labels) and rows (1 to 20, one cell per column); a cell is short text (at most 20 words), a number, $…$ maths or a glossary term.",
  "- chart: chartKind line (numbers that change) or bar (quantities compared); xLabel and yLabel say what is measured, with units (at most 10 words each); xValues (at most 40); series (1 to 4, each a name and one number per x value).",
  "- diagram: steps in order (2 to 8, each a label of at most 6 words and an optional note of at most 15); loops: true when the last step leads back to the first. No branches.",
  'Every number in a visual must be in a document it cites; for numbers you worked out from them, say how in workedOutFrom (e.g. "A = P(1 + r)^t, P = £1,000, r = 5%").',
  "Give each visual a summary (one sentence of at most 40 words on what it shows) and its sources.",
];

// Reads server-sent events one at a time from a streamed response.
export function readEvents(response: Response): {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- events are checked field by field
  next(): Promise<any>;
  // Whether the server has ended the stream with no event left unread.
  ended(): Promise<boolean>;
  close(): Promise<void>;
} {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let done = false;
  // Reads until a whole event is buffered or the stream ends.
  const fill = async (): Promise<void> => {
    while (!buffer.includes("\n\n") && !done) {
      const chunk = await reader.read();
      done = chunk.done;
      buffer += chunk.value ?? "";
    }
  };
  return {
    async next() {
      await fill();
      if (!buffer.includes("\n\n")) throw new Error("The events stream ended.");
      const end = buffer.indexOf("\n\n");
      const event = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = event
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice("data: ".length))
        .join("\n");
      return JSON.parse(data);
    },
    async ended() {
      await fill();
      return done && buffer.trim() === "";
    },
    close: () => reader.cancel(),
  };
}

// A reply the test releases when it chooses, to look at the Session while Claude is still working. `reached` resolves
// once Claude has been asked; `aborted`, once that call has been cancelled, so a test can release it only after.
export function gatedReply(reply: unknown): {
  reply: (request?: { signal?: AbortSignal | undefined }) => Promise<unknown>;
  reached: Promise<void>;
  aborted: Promise<void>;
  release: () => void;
} {
  let release = (): void => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let asked = (): void => {};
  const reached = new Promise<void>((resolve) => (asked = resolve));
  let cancelled = (): void => {};
  const aborted = new Promise<void>((resolve) => (cancelled = resolve));
  return {
    reply: async ({ signal } = {}) => {
      whenAborted(signal, cancelled);
      asked();
      await released;
      return reply;
    },
    reached,
    aborted,
    release: () => release(),
  };
}

// Calls `then` once `signal` is aborted, at once if it already is.
export function whenAborted(signal: AbortSignal | undefined, then: () => void): void {
  if (signal?.aborted === true) then();
  else signal?.addEventListener("abort", then, { once: true });
}
