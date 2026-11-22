// The outer Hono app: the Settings, Sessions folders, crawl and Page set routes, the open Sessions folder's own app
// (every other API request is forwarded to it), plus the built web app when one is served (not in dev, where Vite
// serves it).
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { modeOfCommand } from "../shared/modes";
import { grillCommandSchema, learnCommandSchema, sharedCommandSchema, type SessionsFolders } from "../shared/schemas";
import { createCrawlRoutes } from "./api/crawlRoutes";
import { createPageSetRoutes } from "./api/pageSetRoutes";
import { createRoutes } from "./api/routes";
import { createSessionsFolderRoutes } from "./api/sessionsFolderRoutes";
import { createSettingsRoutes } from "./api/settingsRoutes";
import { createLearnTutor } from "./claude/learnTutor";
import type { ClaudeRunner } from "./claude/runner";
import { createTranslator } from "./claude/translator";
import { createGrillTutor } from "./claude/tutor";
import { createGrillCommands } from "./grill/grillCommands";
import { createIngest, type Ingest } from "./ingest/ingest";
import { createPdfTexts, type PdfTexts } from "./ingest/pdfText";
import { createLearnCommands } from "./learn/learnCommands";
import type { OfficePdfExporter } from "./ingest/officePdfExporter";
import { createSessionService, type SessionService } from "./sessions/service";
import { createSharedCommands } from "./sessions/sharedCommands";
import { createSessionStore, type SessionStore } from "./sessions/store";
import { createTranslateSession } from "./sessions/translateSession";
import { createSessionsFolderControl, type FolderPicker, type SessionsFolderLock } from "./settings/sessionsFolders";
import { createSettingsStore, type SettingsStore } from "./settings/settingsStore";
import { createCrawler } from "./web/crawler";
import { createCrawls } from "./web/crawls";
import type { FolderOpener } from "./folderOpener";
import { createFetchedPagesStore, type FetchedPagesStore } from "./web/fetchedPages";
import { createPageSetStore } from "./web/pageSetStore";
import type { NotionPages } from "./web/notionPages";
import type { PageRenderer } from "./web/pageRenderer";
import type { WebFetcher } from "./web/webFetcher";

export type AppFolders = {
  // The default Sessions folder, listed alone until the learner adds another.
  sessionsFolder: string;
  cacheDir: string;
  // Holds the Settings, such as the Language, and the Sessions folders list; only the Settings store touches it.
  settingsFile: string;
  // Holds Claude's conversation transcripts under projects/.
  claudeConfigDir: string;
};

export type AppDeps = {
  folders: AppFolders;
  runner: ClaudeRunner;
  exporter: OfficePdfExporter;
  // Fetches a Web link's pages, for the Crawler.
  webFetcher: WebFetcher;
  // Renders a Web link's pages built by JavaScript in the installed Edge or Chrome, for the Crawler.
  pageRenderer: PageRenderer;
  // Reads a public Notion site's pages from Notion's page data, for the Crawler, before the browser (ADR 0009).
  notionPages: NotionPages;
  // The Crawler's pause between requests: 1 s by default, 0 in tests.
  crawlPauseMs?: number;
  folderPicker: FolderPicker;
  // Opens a saved Page set's folder in Explorer.
  folderOpener: FolderOpener;
  // Set when the environment fixes the Sessions folder.
  sessionsFolderLock?: SessionsFolderLock;
  webRoot?: string;
};

// The open Sessions folder's service and store, exposed for tests, which wait on its queues. Both follow a switch.
export type App = { hono: Hono; readonly service: SessionService; readonly store: SessionStore };

// Everything that works on one Sessions folder: its store, its service with the command handlers, and its routes.
type OpenSessionsFolder = { store: SessionStore; service: SessionService; app: Hono };

export function createApp(deps: AppDeps): App {
  // The conversion cache and the PDF texts cached beside it belong to the app, not to a Sessions folder, so they
  // outlive a switch.
  const ingest = createIngest({ cacheDir: deps.folders.cacheDir, exporter: deps.exporter });
  const pdfTexts = createPdfTexts(deps.folders.cacheDir);
  const settings = createSettingsStore(deps.folders.settingsFile);
  // Crawls belong to no Session, and the pages they fetch are kept in the cache folder: both outlive a switch too.
  const fetchedPages = createFetchedPagesStore(deps.folders.cacheDir);
  const crawls = createCrawls({
    crawler: createCrawler({
      fetcher: deps.webFetcher,
      renderer: deps.pageRenderer,
      notion: deps.notionPages,
      pages: fetchedPages,
      pauseMs: deps.crawlPauseMs,
    }),
    fetchedPages,
    language: settings.language,
  });
  let open: OpenSessionsFolder | undefined;
  const control = createSessionsFolderControl({
    settings,
    defaultFolder: deps.folders.sessionsFolder,
    lock: deps.sessionsFolderLock,
    isBusy: () => open?.service.hasQueuedCommands() ?? false,
    open(folder) {
      open = openSessionsFolder(folder, deps, ingest, pdfTexts, fetchedPages, () => control.list(), settings);
    },
  });
  // Page sets are saved from the fetched-pages store to folders outside every Sessions folder listed.
  const pageSets = createPageSetStore({
    fetchedPages,
    language: settings.language,
    sessionsFolders: () => control.list().folders,
  });
  const opened = (): OpenSessionsFolder => {
    if (open === undefined) throw new Error("No Sessions folder is open.");
    return open;
  };

  const hono = new Hono();
  hono.route("/", createSettingsRoutes(settings, deps.runner));
  hono.route("/", createSessionsFolderRoutes(control, deps.folderPicker, settings.language));
  hono.route("/", createCrawlRoutes(crawls));
  hono.route("/", createPageSetRoutes(pageSets, deps.folderPicker, deps.folderOpener, settings.language));
  hono.all("/api/*", (c) => opened().app.fetch(c.req.raw, c.env));
  if (deps.webRoot !== undefined) {
    hono.use("*", serveStatic({ root: deps.webRoot }));
    // SPA fallback: every page route is rendered by the web app.
    hono.get("*", serveStatic({ root: deps.webRoot, path: "index.html" }));
  }
  return {
    hono,
    get service() {
      return opened().service;
    },
    get store() {
      return opened().store;
    },
  };
}

// Builds the open Sessions folder's app; a switch builds a new one and drops the old.
function openSessionsFolder(
  folder: string,
  deps: AppDeps,
  ingest: Ingest,
  pdfTexts: PdfTexts,
  // What crawls fetched, which Start makes Documents of.
  fetchedPages: FetchedPagesStore,
  sessionsFolders: () => SessionsFolders,
  // The Language Setting, read when each Claude call is made and each text for the learner is written; the Quiz length
  // Setting, read when each Lesson is written; the Grill question formats Setting, read when each Round is built; the
  // Text size Setting, read when a saved Learn page's stylesheet is served; the Model and Effort Settings, read as each
  // Claude call starts.
  {
    language,
    quizLength,
    grillFormats,
    textSize,
    model,
    effort,
  }: Pick<SettingsStore, "language" | "quizLength" | "grillFormats" | "textSize" | "model" | "effort">,
): OpenSessionsFolder {
  const store = createSessionStore(folder, deps.folders.claudeConfigDir, ingest, fetchedPages, language, pdfTexts);
  const shared = createSharedCommands(store, language);
  const claude = { language, model, effort };
  const grill = createGrillCommands(store, createGrillTutor(deps.runner, claude, grillFormats), language);
  const learn = createLearnCommands(store, createLearnTutor(deps.runner, claude, quizLength), language);
  const translate = createTranslateSession(store, createTranslator(deps.runner, claude), language);
  const service = createSessionService(
    store,
    (sessionId, command, context) => {
      switch (modeOfCommand(command)) {
        case "shared": {
          const sharedCommand = sharedCommandSchema.parse(command);
          return sharedCommand.type === "translateSession"
            ? translate(sessionId, sharedCommand, context)
            : shared(sessionId, sharedCommand, context);
        }
        case "grill":
          return grill(sessionId, grillCommandSchema.parse(command), context);
        case "learn":
          return learn(sessionId, learnCommandSchema.parse(command), context);
      }
    },
    language,
  );
  const app = new Hono();
  app.route("/", createRoutes(store, service, ingest, sessionsFolders, textSize));
  app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  return { store, service, app };
}
