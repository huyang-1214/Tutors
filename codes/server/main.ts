// Wires the real adapters, starts the server on this machine only and opens the browser.
// Flags: --dev (Vite serves the web app and opens the browser), --fake-claude (canned replies, no tokens).
// SESSIONS_DIR fixes the Sessions folder; otherwise settings.json at the repo root lists them.
import { createAdaptorServer, type ServerType } from "@hono/node-server";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { serverHost, serverPort, serverUrl } from "../shared/ports";
import { createApp, type AppFolders } from "./app";
import { fakeClaudeScript } from "./claude/fakeClaudeScript";
import { createDesktopFolderOpener } from "./folderOpener";
import { createScriptedRunner } from "./claude/scriptedRunner";
import { createSdkRunner } from "./claude/sdkRunner";
import { createPowerShellOfficePdfExporter } from "./ingest/officePdfExporter";
import { createWindowsFolderPicker, sessionsFolderLock } from "./settings/sessionsFolders";
import { createNotionPages } from "./web/notionPages";
import { createBrowserPageRenderer } from "./web/pageRenderer";
import { createNodeWebFetcher } from "./web/webFetcher";

const flags = new Set(process.argv.slice(2));
const dev = flags.has("--dev");
const fakeClaude = flags.has("--fake-claude");

const codesDir = resolve(import.meta.dirname, "..");
const repoDir = resolve(codesDir, "..");
const folders: AppFolders = {
  sessionsFolder: join(repoDir, "sessions"),
  cacheDir: process.env.CACHE_DIR ?? join(codesDir, "cache"),
  settingsFile: join(repoDir, "settings.json"),
  claudeConfigDir: process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"),
};

const webFetcher = createNodeWebFetcher();
const app = createApp({
  folders,
  runner: fakeClaude ? createScriptedRunner(fakeClaudeScript) : createSdkRunner(),
  exporter: createPowerShellOfficePdfExporter(join(codesDir, "scripts", "export-pdf.ps1")),
  webFetcher,
  pageRenderer: createBrowserPageRenderer(),
  notionPages: createNotionPages(webFetcher),
  folderPicker: createWindowsFolderPicker(),
  folderOpener: createDesktopFolderOpener(),
  sessionsFolderLock: sessionsFolderLock(process.env),
  webRoot: dev ? undefined : join(codesDir, "dist", "web"),
});

try {
  await listen();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  console.error(
    `Port ${serverPort} on ${serverHost} is already in use, so Learn & Grill can't start.\n` +
      `Another copy is probably running: open ${serverUrl} in your browser, or close the other copy and start again.`,
  );
  process.exit(1);
}

console.log(
  `Learn & Grill is running at ${serverUrl}${fakeClaude ? " with fake Claude (canned replies, no tokens)" : ""}.`,
);
if (!dev) openBrowser(serverUrl);

function listen(): Promise<ServerType> {
  const server = createAdaptorServer({ fetch: app.hono.fetch });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(serverPort, serverHost, () => resolve(server));
  });
}

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true }).unref();
}
