import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

async function readSettings(app: TestApp): Promise<unknown> {
  const response = await app.request("/api/settings");
  expect(response.status).toBe(200);
  return response.json();
}

function putSettings(app: TestApp, body: unknown): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function changeFolders(app: TestApp, change: unknown): Promise<Response> {
  return app.request("/api/sessions-folders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
}

describe("the Language Setting", () => {
  it("is English when nothing is saved", async () => {
    harness = await createTestApp();

    const response = await harness.request("/api/settings");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ language: "en" });
  });

  it("changes and answers with the change, without writing the settings file", async () => {
    harness = await createTestApp();

    const response = await putSettings(harness, { language: "zh" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ language: "zh" });
    expect(await readSettings(harness)).toEqual({ language: "zh" });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it("is English again when the app is closed and reopened", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh" });

    harness.restart();

    expect(await readSettings(harness)).toEqual({ language: "en" });
  });

  it.each([
    ["a Language it doesn't know", { language: "fr" }],
    ["no Language", {}],
    ["a body that isn't JSON", "zh"],
  ])("refuses %s and changes nothing", async (_, body) => {
    harness = await createTestApp();

    const response = await putSettings(harness, body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
    expect(await readSettings(harness)).toEqual({ language: "en" });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it.each([
    ["Chinese", "zh"],
    ["a Language it doesn't know", "fr"],
  ])("is English at launch when the settings file holds %s, and leaves the file as it is", async (_, saved) => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ language: saved, theme: "dark" }));
    harness.restart();

    expect(await readSettings(harness)).toEqual({ language: "en" });
    await putSettings(harness, { language: "zh" });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({ language: saved, theme: "dark" });
  });
});

describe("the Language and the Sessions folders", () => {
  it("keeps the Language when the Sessions folders change, saving only the folders", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh" });
    const study = join(dirname(harness.folders.sessionsFolder), "Study");

    expect((await changeFolders(harness, { type: "add", folder: study })).status).toBe(200);

    expect(await readSettings(harness)).toEqual({ language: "zh" });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [harness.folders.sessionsFolder, study],
      currentSessionsFolder: study,
    });
    harness.restart();
    expect(await readSettings(harness)).toEqual({ language: "en" });
  });

  it("keeps the Sessions folders and every other key when the Language changes", async () => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ theme: "dark" }));
    harness.restart();
    const study = join(dirname(harness.folders.sessionsFolder), "Study");
    await changeFolders(harness, { type: "add", folder: study });

    expect((await putSettings(harness, { language: "zh" })).status).toBe(200);

    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      theme: "dark",
      sessionsFolders: [harness.folders.sessionsFolder, study],
      currentSessionsFolder: study,
    });
    harness.restart();
    expect((await (await harness.request("/api/sessions")).json()).sessionsFolders).toEqual({
      folders: [harness.folders.sessionsFolder, study],
      currentFolder: study,
    });
  });
});
