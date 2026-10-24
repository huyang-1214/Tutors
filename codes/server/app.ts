// The outer Hono app: the API, plus the built web app when one is served (not in dev, where Vite serves it).
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createRoutes } from "./api/routes";
import type { ClaudeRunner } from "./claude/runner";
import { createGrillTutor } from "./claude/tutor";
import { createGrillCommands } from "./grill/grillCommands";
import type { OfficePdfExporter } from "./ingest/officePdfExporter";
import { createSessionService, type SessionService } from "./sessions/service";
import { createSessionStore } from "./sessions/store";

export type AppFolders = {
  sessionsFolder: string;
  cacheDir: string;
  settingsFile: string;
  // Holds Claude's conversation transcripts under projects/.
  claudeConfigDir: string;
};

export type AppDeps = {
  folders: AppFolders;
  runner: ClaudeRunner;
  exporter: OfficePdfExporter;
  webRoot?: string;
};

// The service is exposed for tests, which wait on its queues.
export type App = { hono: Hono; service: SessionService };

export function createApp(deps: AppDeps): App {
  const store = createSessionStore(deps.folders.sessionsFolder);
  const service = createSessionService(store, createGrillCommands(store, createGrillTutor(deps.runner)));
  const hono = new Hono();
  hono.route("/", createRoutes(store, service));
  hono.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  if (deps.webRoot !== undefined) {
    hono.use("*", serveStatic({ root: deps.webRoot }));
    // SPA fallback: every page route is rendered by the web app.
    hono.get("*", serveStatic({ root: deps.webRoot, path: "index.html" }));
  }
  return { hono, service };
}
