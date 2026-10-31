import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, setLanguage, type TestApp } from "./testApp";

let harness: TestApp | undefined;
const elsewhere: string[] = [];
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
  for (const folder of elsewhere.splice(0)) rmSync(folder, { recursive: true, force: true });
});

// A temp folder outside the harness's, as a learner's other drive would be.
function otherPlace(): string {
  const folder = mkdtempSync(join(tmpdir(), "grill-folders-"));
  elsewhere.push(folder);
  return folder;
}

const water = { name: "water.md", content: "Water moves between sea, sky and land." };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- home data is checked field by field
async function readHome(app: TestApp): Promise<any> {
  const response = await app.request("/api/sessions");
  expect(response.status).toBe(200);
  return response.json();
}

function changeFolders(app: TestApp, change: unknown): Promise<Response> {
  return app.request("/api/sessions-folders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
}

describe("the Sessions folders list", () => {
  it("starts with the default Sessions folder alone, open, when there is no settings file", async () => {
    harness = await createTestApp();

    const home = await readHome(harness);

    expect(home.sessionsFolders).toEqual({
      folders: [harness.folders.sessionsFolder],
      currentFolder: harness.folders.sessionsFolder,
    });
    expect(home.sessionsRoot).toBe(harness.folders.sessionsFolder);
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });
});

describe("adding a Sessions folder", () => {
  it("creates the folder, lists it, opens it and saves the list", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");
    const study = join(otherPlace(), "Study", "Sessions");

    const response = await changeFolders(harness, { type: "add", folder: study });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ folders: [harness.folders.sessionsFolder, study], currentFolder: study });
    expect(existsSync(study)).toBe(true);
    const home = await readHome(harness);
    expect(home).toMatchObject({ sessions: [], takenNames: [], sessionsRoot: study });
    expect(home.sessionsFolders).toEqual({ folders: [harness.folders.sessionsFolder, study], currentFolder: study });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [harness.folders.sessionsFolder, study],
      currentSessionsFolder: study,
    });
  });

  it("puts new Sessions in the open folder and shows only that folder's Sessions", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");
    const study = otherPlace();
    await changeFolders(harness, { type: "add", folder: study });

    await postSession(harness, { name: "Tides", files: [water] });
    await harness.whenIdle("Tides");

    expect(existsSync(join(study, "Tides", "session.json"))).toBe(true);
    expect((await readHome(harness)).sessions.map(({ id }: { id: string }) => id)).toEqual(["Tides"]);
    expect((await harness.request("/api/sessions/Water%20cycle")).status).toBe(404);
    expect((await readView(harness, "Tides")).session.title).toBe("Tides");
  });

  it.each([
    ["a relative path", "Study\\Sessions"],
    ["a path from the drive's root without the drive", "\\Study\\Sessions"],
    ["a blank path", "  "],
  ])("refuses %s", async (_, folder) => {
    harness = await createTestApp();

    const response = await changeFolders(harness, { type: "add", folder });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Give the folder's full path, e.g. D:\\Study\\Sessions" });
    expect((await readHome(harness)).sessionsFolders.folders).toEqual([harness.folders.sessionsFolder]);
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it("refuses a single Session's own folder", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");
    const sessionFolder = join(harness.folders.sessionsFolder, "Water cycle");

    const response = await changeFolders(harness, { type: "add", folder: sessionFolder });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "That is one Session's own folder. Add the folder that holds your Sessions.",
    });
    expect((await readHome(harness)).sessionsFolders.folders).toEqual([harness.folders.sessionsFolder]);
  });

  it("refuses a file", async () => {
    harness = await createTestApp();
    const file = join(otherPlace(), "notes.txt");
    writeFileSync(file, "Not a folder.");

    const response = await changeFolders(harness, { type: "add", folder: file });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: `${file} is a file, not a folder.` });
  });

  it("opens a listed folder again instead of listing it twice", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");
    const study = otherPlace();
    await changeFolders(harness, { type: "add", folder: study });

    await changeFolders(harness, { type: "add", folder: harness.folders.sessionsFolder });

    const home = await readHome(harness);
    expect(home.sessions.map(({ id }: { id: string }) => id)).toEqual(["Water cycle"]);
    expect(home.sessionsFolders).toEqual({
      folders: [harness.folders.sessionsFolder, study],
      currentFolder: harness.folders.sessionsFolder,
    });
  });
});

// A harness with a Session "Water cycle" in the default folder and an empty second folder, listed and open.
async function withTwoFolders(): Promise<{ app: TestApp; first: string; second: string }> {
  const app = await createTestApp();
  await postSession(app, { name: "Water cycle", files: [water] });
  await app.whenIdle("Water cycle");
  const second = otherPlace();
  expect((await changeFolders(app, { type: "add", folder: second })).status).toBe(200);
  return { app, first: app.folders.sessionsFolder, second };
}

describe("selecting a Sessions folder", () => {
  it("opens a listed folder with only its Sessions, and saves which one is open", async () => {
    const { app, first, second } = await withTwoFolders();
    harness = app;

    const response = await changeFolders(app, { type: "select", folder: first });

    expect(await response.json()).toEqual({ folders: [first, second], currentFolder: first });
    const home = await readHome(app);
    expect(home.sessions.map(({ id }: { id: string }) => id)).toEqual(["Water cycle"]);
    expect(home.sessionsRoot).toBe(first);
    expect(JSON.parse(readFileSync(app.folders.settingsFile, "utf8")).currentSessionsFolder).toBe(first);
  });

  it("refuses a folder that isn't listed", async () => {
    const { app, first, second } = await withTwoFolders();
    harness = app;

    const response = await changeFolders(app, { type: "select", folder: otherPlace() });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "That folder isn't in the list. Add it first." });
    expect((await readHome(app)).sessionsFolders).toEqual({ folders: [first, second], currentFolder: second });
  });

  it("refuses a listed folder that no longer exists", async () => {
    const { app, first, second } = await withTwoFolders();
    harness = app;
    await changeFolders(app, { type: "select", folder: first });
    rmSync(second, { recursive: true, force: true });

    const response = await changeFolders(app, { type: "select", folder: second });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: `${second} no longer exists. Remove it from the list, or add it again.`,
    });
    expect((await readHome(app)).sessionsFolders.currentFolder).toBe(first);
  });
});

describe("removing a Sessions folder", () => {
  it("forgets a folder that isn't open, leaving it and its Sessions on disk", async () => {
    const { app, first, second } = await withTwoFolders();
    harness = app;
    await changeFolders(app, { type: "select", folder: second });

    const response = await changeFolders(app, { type: "remove", folder: first });

    expect(await response.json()).toEqual({ folders: [second], currentFolder: second });
    expect(existsSync(join(first, "Water cycle", "session.json"))).toBe(true);
    expect(JSON.parse(readFileSync(app.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [second],
      currentSessionsFolder: second,
    });
  });

  it("opens the first remaining folder when the open one is removed", async () => {
    const { app, first, second } = await withTwoFolders();
    harness = app;

    const response = await changeFolders(app, { type: "remove", folder: second });

    expect(await response.json()).toEqual({ folders: [first], currentFolder: first });
    expect((await readHome(app)).sessions.map(({ id }: { id: string }) => id)).toEqual(["Water cycle"]);
    expect(existsSync(second)).toBe(true);
  });

  it("never removes the last folder", async () => {
    harness = await createTestApp();

    const response = await changeFolders(harness, { type: "remove", folder: harness.folders.sessionsFolder });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "The list needs at least one folder." });
    expect((await readHome(harness)).sessionsFolders.folders).toEqual([harness.folders.sessionsFolder]);
  });

  it("refuses a folder that isn't listed", async () => {
    const { app } = await withTwoFolders();
    harness = app;

    const response = await changeFolders(app, { type: "remove", folder: otherPlace() });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "That folder isn't in the list." });
  });
});

describe("switching while Claude works", () => {
  it.each([
    ["add", (second: string) => ({ type: "add", folder: join(second, "More") })],
    ["select", (second: string) => ({ type: "select", folder: second })],
    ["remove", (second: string) => ({ type: "remove", folder: second })],
  ])("refuses to %s until every command has finished", async (_, change) => {
    const { app, first, second } = await withTwoFolders();
    harness = app;
    await changeFolders(app, { type: "select", folder: first });
    const gate = gatedReply({ summary: "Tides follow the moon.", ideas: [], glossary: [] });
    app.setReply("brief", gate.reply);
    await postSession(app, { name: "Tides", files: [water] });
    await gate.reached;

    const refused = await changeFolders(app, change(second));

    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({
      error: "Claude is still working on a Session; switch folders once it's done.",
    });
    expect((await readHome(app)).sessionsFolders).toEqual({ folders: [first, second], currentFolder: first });

    gate.release();
    await app.whenIdle("Tides");
    expect((await changeFolders(app, change(second))).status).toBe(200);
  });
});

describe("closing and reopening the app", () => {
  it("opens the folder that was open, with the same list, keeping other settings", async () => {
    const { app, first, second } = await withTwoFolders();
    harness = app;
    const saved = JSON.parse(readFileSync(app.folders.settingsFile, "utf8"));
    writeFileSync(app.folders.settingsFile, JSON.stringify({ ...saved, theme: "dark" }));

    app.restart();

    const home = await readHome(app);
    expect(home.sessionsFolders).toEqual({ folders: [first, second], currentFolder: second });
    expect(home.sessions).toEqual([]);
    await changeFolders(app, { type: "select", folder: first });
    expect(JSON.parse(readFileSync(app.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [first, second],
      currentSessionsFolder: first,
      theme: "dark",
    });
    app.restart();
    expect((await readHome(app)).sessions.map(({ id }: { id: string }) => id)).toEqual(["Water cycle"]);
  });

  it("falls back on a saved list that isn't a list, keeping the other settings when it next saves", async () => {
    harness = await createTestApp();
    const home = harness.folders.sessionsFolder;
    const study = otherPlace();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ sessionsFolders: study, theme: "dark" }));

    harness.restart();

    expect((await readHome(harness)).sessionsFolders).toEqual({ folders: [home], currentFolder: home });
    await changeFolders(harness, { type: "add", folder: study });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [home, study],
      currentSessionsFolder: study,
      theme: "dark",
    });
  });

  it("falls back on a saved open folder that isn't a path, keeping the list and the other settings", async () => {
    harness = await createTestApp();
    const home = harness.folders.sessionsFolder;
    const study = otherPlace();
    writeFileSync(
      harness.folders.settingsFile,
      JSON.stringify({ sessionsFolders: [study, home], currentSessionsFolder: 42, theme: "dark" }),
    );

    harness.restart();

    expect((await readHome(harness)).sessionsFolders).toEqual({ folders: [study, home], currentFolder: study });
    await changeFolders(harness, { type: "select", folder: home });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [study, home],
      currentSessionsFolder: home,
      theme: "dark",
    });
  });

  it("opens the first listed folder when the saved open folder isn't listed", async () => {
    harness = await createTestApp();
    const study = otherPlace();
    writeFileSync(
      harness.folders.settingsFile,
      JSON.stringify({ sessionsFolders: [study, harness.folders.sessionsFolder], currentSessionsFolder: "D:\\Gone" }),
    );

    harness.restart();

    expect((await readHome(harness)).sessionsFolders).toEqual({
      folders: [study, harness.folders.sessionsFolder],
      currentFolder: study,
    });
  });
});

describe("a Sessions folder fixed by SESSIONS_DIR", () => {
  it("lists that folder alone with the reason, keeps new Sessions there and refuses every change", async () => {
    const fixed = join(otherPlace(), "Managed");
    harness = await createTestApp({ env: { SESSIONS_DIR: fixed } });

    const home = await readHome(harness);
    expect(home.sessionsFolders).toEqual({
      folders: [fixed],
      currentFolder: fixed,
      lockedReason: "set by the SESSIONS_DIR environment variable",
    });
    expect(home.sessionsRoot).toBe(fixed);
    for (const change of [
      { type: "add", folder: otherPlace() },
      { type: "select", folder: fixed },
      { type: "remove", folder: fixed },
    ]) {
      const refused = await changeFolders(harness, change);
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({
        error: "The Sessions folder is set by the SESSIONS_DIR environment variable, so it can't be changed here.",
      });
    }
    const browse = await harness.request("/api/sessions-folders/browse", { method: "POST" });
    expect(browse.status).toBe(400);
    expect(harness.folderPicker.picks).toBe(0);
    await postSession(harness, { name: "Tides", files: [water] });
    await harness.whenIdle("Tides");
    expect(existsSync(join(fixed, "Tides", "session.json"))).toBe(true);
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });
});

describe("browsing for a folder", () => {
  it.each([
    ["the chosen folder", "D:\\Study\\Sessions"],
    ["null when the learner cancels", null],
  ])("answers %s and changes nothing", async (_, chosen) => {
    harness = await createTestApp();
    harness.folderPicker.next = chosen;

    const response = await harness.request("/api/sessions-folders/browse", { method: "POST" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ folder: chosen });
    expect(harness.folderPicker.picks).toBe(1);
    expect((await readHome(harness)).sessionsFolders.folders).toEqual([harness.folders.sessionsFolder]);
  });

  it("describes the folder wanted in the Language", async () => {
    harness = await createTestApp();
    await harness.request("/api/sessions-folders/browse", { method: "POST" });
    await setLanguage(harness, "zh");
    await harness.request("/api/sessions-folders/browse", { method: "POST" });

    expect(harness.folderPicker.descriptions).toEqual(["Choose a folder to keep Sessions in", "选择存放会话的文件夹"]);
  });
});

describe("an invalid change", () => {
  it.each([
    ["an unknown type", { type: "rename", folder: "D:\\Study" }],
    ["no folder", { type: "add" }],
    ["a body that isn't JSON", "add D:\\Study"],
  ])("answers 400 for %s", async (_, body) => {
    harness = await createTestApp();

    const response = await harness.request("/api/sessions-folders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
  });
});
