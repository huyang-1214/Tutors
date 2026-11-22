import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

// The Model Settings with nothing saved: Opus 5.5 at high, from the built-in Model list.
const builtInModel = {
  model: "claude-opus-5-5",
  effort: "high",
  modelList: {
    updatedAt: null,
    models: [
      {
        value: "claude-opus-5-5",
        displayName: "Opus 5.5",
        description: "Claude Opus 5.5",
        supportsEffort: true,
        supportedEffortLevels: ["high"],
      },
    ],
  },
};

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
    expect(await response.json()).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
  });

  it("changes and answers with the change, without writing the settings file", async () => {
    harness = await createTestApp();

    const response = await putSettings(harness, { language: "zh" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      language: "zh",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(await readSettings(harness)).toEqual({
      language: "zh",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it("is English again when the app is closed and reopened", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh" });

    harness.restart();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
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
    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it.each([
    ["Chinese", "zh"],
    ["a Language it doesn't know", "fr"],
  ])("is English at launch when the settings file holds %s, and leaves the file as it is", async (_, saved) => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ language: saved, theme: "dark" }));
    harness.restart();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    await putSettings(harness, { language: "zh" });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({ language: saved, theme: "dark" });
  });
});

describe("the Quiz length Setting", () => {
  it("is 4 when nothing is saved", async () => {
    harness = await createTestApp();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
  });

  it("changes, answers with every Setting and saves only the Quiz length", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh" });

    const response = await putSettings(harness, { quizLength: 6 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      language: "zh",
      quizLength: 6,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({ quizLength: 6 });
  });

  it("is kept when the app is closed and reopened, while the Language is English again", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh", quizLength: 2 });

    harness.restart();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 2,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
  });

  it.each([
    ["no questions", { quizLength: 0 }],
    ["more than 8 questions", { quizLength: 9 }],
    ["a part of a question", { quizLength: 2.5 }],
    ["a number written as text", { quizLength: "3" }],
    ["a good Quiz length with a Language it doesn't know", { language: "fr", quizLength: 3 }],
  ])("refuses %s and changes nothing", async (_, body) => {
    harness = await createTestApp();

    const response = await putSettings(harness, body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it.each([
    ["no questions", 0],
    ["more than 8 questions", 9],
    ["text", "six"],
  ])("is 4 at launch when the settings file holds %s, keeping every other key", async (_, saved) => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ quizLength: saved, theme: "dark" }));
    harness.restart();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    await putSettings(harness, { quizLength: 5 });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({ quizLength: 5, theme: "dark" });
  });
});

describe("the Grill question formats Setting", () => {
  it("is Open answer only when nothing is saved", async () => {
    harness = await createTestApp();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
  });

  it("changes, answers with every Setting and saves only the formats", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh" });

    const response = await putSettings(harness, { grillFormats: ["single", "multiple"] });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      language: "zh",
      quizLength: 4,
      grillFormats: ["single", "multiple"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      grillFormats: ["single", "multiple"],
    });
  });

  it("is saved with the Quiz length in one change", async () => {
    harness = await createTestApp();

    await putSettings(harness, { quizLength: 6, grillFormats: ["open", "multiple"] });
    await putSettings(harness, { quizLength: 3 });

    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      quizLength: 3,
      grillFormats: ["open", "multiple"],
    });
  });

  it("is kept when the app is closed and reopened, while the Language is English again", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh", grillFormats: ["open", "single", "multiple"] });

    harness.restart();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open", "single", "multiple"],
      textSize: "normal",
      ...builtInModel,
    });
  });

  it.each([
    ["no format at all", { grillFormats: [] }],
    ["a format it doesn't know", { grillFormats: ["open", "true-false"] }],
    ["a format twice", { grillFormats: ["single", "single"] }],
    ["one format not in a list", { grillFormats: "open" }],
    ["good formats with a Language it doesn't know", { language: "fr", grillFormats: ["single"] }],
    ["good formats with a Quiz length that doesn't fit", { quizLength: 9, grillFormats: ["single"] }],
  ])("refuses %s and changes nothing", async (_, body) => {
    harness = await createTestApp();

    const response = await putSettings(harness, body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it.each([
    ["no format", []],
    ["a format it doesn't know", ["open", "essay"]],
    ["a format twice", ["open", "open"]],
    ["text", "multiple"],
  ])("is Open answer only at launch when the settings file holds %s, keeping every other key", async (_, saved) => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ grillFormats: saved, quizLength: 6, theme: "dark" }));
    harness.restart();

    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 6,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    await putSettings(harness, { grillFormats: ["multiple"] });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      grillFormats: ["multiple"],
      quizLength: 6,
      theme: "dark",
    });
  });
});

describe("the Text size Setting", () => {
  it("is Normal when nothing is saved", async () => {
    harness = await createTestApp();

    expect(await readSettings(harness)).toMatchObject({ textSize: "normal" });
  });

  it("changes, answers with every Setting and saves only the Text size", async () => {
    harness = await createTestApp();

    const response = await putSettings(harness, { textSize: "large" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "large",
      ...builtInModel,
    });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({ textSize: "large" });
  });

  it("is kept when the app is closed and reopened", async () => {
    harness = await createTestApp();
    await putSettings(harness, { textSize: "extraLarge" });

    harness.restart();

    expect(await readSettings(harness)).toMatchObject({ textSize: "extraLarge" });
  });

  it.each([
    ["a size it doesn't know", { textSize: "huge" }],
    ["a size as a number", { textSize: 1.15 }],
    ["a good size with a Quiz length that doesn't fit", { quizLength: 9, textSize: "small" }],
  ])("refuses %s and changes nothing", async (_, body) => {
    harness = await createTestApp();

    const response = await putSettings(harness, body);

    expect(response.status).toBe(400);
    expect(await readSettings(harness)).toMatchObject({ textSize: "normal" });
    expect(existsSync(harness.folders.settingsFile)).toBe(false);
  });

  it("is Normal at launch when the settings file holds a size it doesn't know, keeping every other key", async () => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ textSize: "tiny", theme: "dark" }));
    harness.restart();

    expect(await readSettings(harness)).toMatchObject({ textSize: "normal" });
    await putSettings(harness, { textSize: "small" });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      textSize: "small",
      theme: "dark",
    });
  });
});

describe("the Language and the Sessions folders", () => {
  it("keeps the Language when the Sessions folders change, saving only the folders", async () => {
    harness = await createTestApp();
    await putSettings(harness, { language: "zh" });
    const study = join(dirname(harness.folders.sessionsFolder), "Study");

    expect((await changeFolders(harness, { type: "add", folder: study })).status).toBe(200);

    expect(await readSettings(harness)).toEqual({
      language: "zh",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      sessionsFolders: [harness.folders.sessionsFolder, study],
      currentSessionsFolder: study,
    });
    harness.restart();
    expect(await readSettings(harness)).toEqual({
      language: "en",
      quizLength: 4,
      grillFormats: ["open"],
      textSize: "normal",
      ...builtInModel,
    });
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
