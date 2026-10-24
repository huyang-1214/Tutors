// The outer Hono app: the API, plus the built web app when one is served (not in dev, where Vite serves it).
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createRoutes } from "./api/routes";
import type { ClaudeRunner } from "./claude/runner";
import type { OfficePdfExporter } from "./ingest/officePdfExporter";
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

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.route("/", createRoutes(createSessionStore(deps.folders.sessionsFolder)));
  app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  if (deps.webRoot !== undefined) {
    app.use("*", serveStatic({ root: deps.webRoot }));
    // SPA fallback: every page route is rendered by the web app.
    app.get("*", serveStatic({ root: deps.webRoot, path: "index.html" }));
  }
  return app;
}
