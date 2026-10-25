// The outer Hono app: the API, plus the built web app when one is served (not in dev, where Vite serves it).
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { grillCommandSchema, sharedCommandSchema } from "../shared/schemas";
import { createRoutes } from "./api/routes";
import type { ClaudeRunner } from "./claude/runner";
import { createGrillTutor } from "./claude/tutor";
import { createGrillCommands } from "./grill/grillCommands";
import { createIngest } from "./ingest/ingest";
import type { OfficePdfExporter } from "./ingest/officePdfExporter";
import { createSessionService, type SessionService } from "./sessions/service";
import { createSharedCommands } from "./sessions/sharedCommands";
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
  const ingest = createIngest({ cacheDir: deps.folders.cacheDir, exporter: deps.exporter });
  const store = createSessionStore(deps.folders.sessionsFolder, deps.folders.claudeConfigDir, ingest);
  const shared = createSharedCommands(store);
  const grill = createGrillCommands(store, createGrillTutor(deps.runner));
  const service = createSessionService(store, (sessionId, command, context) => {
    const sharedCommand = sharedCommandSchema.safeParse(command);
    return sharedCommand.success
      ? shared(sessionId, sharedCommand.data, context)
      : grill(sessionId, grillCommandSchema.parse(command), context);
  });
  const hono = new Hono();
  hono.route("/", createRoutes(store, service, ingest));
  hono.all("/api/*", (c) => c.json({ error: "Not found." }, 404));
  if (deps.webRoot !== undefined) {
    hono.use("*", serveStatic({ root: deps.webRoot }));
    // SPA fallback: every page route is rendered by the web app.
    hono.get("*", serveStatic({ root: deps.webRoot, path: "index.html" }));
  }
  return { hono, service };
}
