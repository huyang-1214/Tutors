// The in-process API test harness: the app on temp folders, with the scripted ClaudeRunner and the fake Office
// exporter. Claude and Office sit outside the app, so they survive restart() like the folders do.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { createApp, type AppFolders } from "../app";
import { fakeClaudeScript } from "../claude/fakeClaudeScript";
import type { ClaudeStep, StepRequest } from "../claude/runner";
import { createScriptedRunner, type ClaudeScript, type ScriptedRunner } from "../claude/scriptedRunner";
import { createFakeOfficePdfExporter, type FakeOfficePdfExporter } from "../ingest/officePdfExporter";

type StepReply<S extends ClaudeStep> = (request: StepRequest<S>) => unknown;

export type TestApp = {
  request(path: string, init?: RequestInit): Promise<Response>;
  runner: ScriptedRunner;
  exporter: FakeOfficePdfExporter;
  folders: AppFolders;
  // Replaces a step's default reply (fake Claude's) for the rest of the test.
  setReply<S extends ClaudeStep>(step: S, reply: StepReply<S>): void;
  // A new app on the same folders, as after closing and reopening the app.
  restart(): void;
  cleanup(): Promise<void>;
};

export type TestAppOptions = { webRoot?: string };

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
  const runner = createScriptedRunner((request) => (replies.get(request.step) ?? fakeClaudeScript)(request));
  const exporter = createFakeOfficePdfExporter();
  const build = (): Hono => createApp({ folders, runner, exporter, webRoot: options.webRoot });
  let app = build();

  return {
    request: async (path, init) => app.request(path, init),
    runner,
    exporter,
    folders,
    setReply(step, reply) {
      replies.set(step, reply as ClaudeScript);
    },
    restart() {
      app = build();
    },
    async cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}
