// The outer Hono app: the Sessions folders routes, the open Sessions folder's own app (every other API request is
// forwarded to it), plus the built web app when one is served (not in dev, where Vite serves it).
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { grillCommandSchema, sharedCommandSchema, type SessionsFolders } from "../shared/schemas";
import { createRoutes } from "./api/routes";
import { createSessionsFolderRoutes } from "./api/sessionsFolderRoutes";
import type { ClaudeRunner } from "./claude/runner";
import { createGrillTutor } from "./claude/tutor";
import { createGrillCommands } from "./grill/grillCommands";
import { createIngest, type Ingest } from "./ingest/ingest";
import type { OfficePdfExporter } from "./ingest/officePdfExporter";
import { createSessionService, type SessionService } from "./sessions/service";
import { createSharedCommands } from "./sessions/sharedCommands";
import { createSessionStore, type SessionStore } from "./sessions/store";
import { createSessionsFolderControl, type FolderPicker, type SessionsFolderLock } from "./settings/sessionsFolders";

export type AppFolders = {
  // The default Sessions folder, listed alone until the learner adds another.
  sessionsFolder: string;
  cacheDir: string;
  // Holds the Sessions folders list.
  settingsFile: string;
  // Holds Claude's conversation transcripts under projects/.
  claudeConfigDir: string;
};

export type AppDeps = {
  folders: AppFolders;
  runner: ClaudeRunner;
  exporter: OfficePdfExporter;
  folderPicker: FolderPicker;
  // Set when the environment fixes the Sessions folder.
  sessionsFolderLock?: SessionsFolderLock;
  webRoot?: string;
};

// The open Sessions folder's service and store, exposed for tests, which wait on its queues. Both follow a switch.
export type App = { hono: Hono; readonly service: SessionService; readonly store: SessionStore };

// Everything that works on one Sessions folder: its store, its service with the command handlers, and its routes.
type OpenSessionsFolder = { store: SessionStore; service: SessionService; app: Hono };

export function createApp(deps: AppDeps): App {
  // The conversion cache belongs to the app, not to a Sessions folder, so it outlives a switch.
  const ingest = createIngest({ cacheDir: deps.folders.cacheDir, exporter: deps.exporter });
  let open: OpenSessionsFolder | undefined;
  const control = createSessionsFolderControl({
    settingsFile: deps.folders.settingsFile,
    defaultFolder: deps.folders.sessionsFolder,
    lock: deps.sessionsFolderLock,
    isBusy: () => open?.service.hasQueuedCommands() ?? false,
    open(folder) {
      open = openSessionsFolder(folder, deps, ingest, () => control.list());
    },
  });
  const opened = (): OpenSessionsFolder => {
    if (open === undefined) throw new Error("No Sessions folder is open.");
    return open;
  };

  const hono = new Hono();
  hono.route("/", createSessionsFolderRoutes(control, deps.folderPicker));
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
  sessionsFolders: () => SessionsFolders,
): OpenSessionsFolder {
  const store = createSessionStore(folder, deps.folders.claudeConfigDir, ingest);
  const shared = createSharedCommands(store);
  const grill = createGrillCommands(store, createGrillTutor(deps.runner));
  const service = createSessionService(store, (sessionId, command, context) => {
    const sharedCommand = sharedCommandSchema.safeParse(command);
    return sharedCommand.success
      ? shared(sessionId, sharedCommand.data, context)
      : grill(sessionId, grillCommandSchema.parse(command), context);
  });
  const app = new Hono();
  app.route("/", createRoutes(store, service, ingest, sessionsFolders));
  app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  return { store, service, app };
}
