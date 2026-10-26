import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, readView, sendCommand, type DroppedFile, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const word: DroppedFile = {
  name: "water-cycle.docx",
  content: new Uint8Array(readFileSync(join(import.meta.dirname, "..", "ingest", "fixtures", "water-cycle.docx"))),
};
const wordSha256 = "5d20b10208297436bdf9e596d2605d2d60a92d858225f75d85821874f2a62ddd";
const notes: DroppedFile = { name: "notes.md", content: "# Rain\nIt falls." };
const notesSha256 = "fab3b9d41361e96c232256d3969d78e8dbccb70afa61d00fba730acf8deb994c";

// The Session every test copies: a Word Document and a Markdown one, Directions and the Sonnet model.
async function original(app: TestApp): Promise<string> {
  await postSession(app, {
    name: "Water cycle",
    directions: "Focus on rain.",
    model: "claude-sonnet-5-5",
    files: [word, notes],
  });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

function prefill(app: TestApp, sessionId: string): Promise<Response> {
  return app.request(`/api/sessions/${encodeURIComponent(sessionId)}/copy-prefill`);
}

describe("the Copy prefill", () => {
  it("gives the original's id, a suggested name, its Directions, model and Documents with their hashes and words", async () => {
    harness = await createTestApp();
    await original(harness);

    const response = await prefill(harness, "Water cycle");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      copiedFrom: "Water cycle",
      suggestedName: "Water cycle copy",
      directions: "Focus on rain.",
      model: "claude-sonnet-5-5",
      files: [
        { name: "water-cycle.docx", sha256: wordSha256, words: expect.any(Number) },
        // "# Rain\nIt falls.": the words of its text, as Claude reads it.
        { name: "notes.md", sha256: notesSha256, words: 4 },
      ],
      webLinks: [],
    });
  });

  it("gives no words for a Document whose text the server doesn't read (a PDF)", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Rain", files: [{ name: "rain.pdf", content: "%PDF-1.4 rain" }] });
    await harness.whenIdle("Rain");

    const { files } = await (await prefill(harness, "Rain")).json();

    expect(files).toEqual([{ name: "rain.pdf", sha256: expect.any(String) }]);
  });

  it("suggests “copy (2)”, “copy (3)”… once the plain copy name is taken", async () => {
    harness = await createTestApp();
    await original(harness);
    await postSession(harness, { name: "Water cycle copy", files: [notes] });
    await postSession(harness, { name: "Water cycle copy (2)", files: [notes] });

    const { suggestedName } = await (await prefill(harness, "Water cycle")).json();

    expect(suggestedName).toBe("Water cycle copy (3)");
  });

  it("names the copy after the title shown, once the Session is renamed", async () => {
    harness = await createTestApp();
    await original(harness);
    await sendCommand(harness, "Water cycle", { type: "renameSession", title: "Rain basics" });

    const body = await (await prefill(harness, "Water cycle")).json();

    expect(body).toMatchObject({ copiedFrom: "Water cycle", suggestedName: "Rain basics copy" });
  });

  it("answers 404 for a Session that isn't there", async () => {
    harness = await createTestApp();

    const response = await prefill(harness, "Nowhere");

    expect(response.status).toBe(404);
  });
});

describe("creating a Copy", () => {
  it("keeps one Document from the original, drops one, adds one, and starts Grill afresh", async () => {
    harness = await createTestApp();
    await original(harness);
    await sendCommand(harness, "Water cycle", { type: "acceptBriefing" });
    const originalFolder = join(harness.folders.sessionsFolder, "Water cycle");
    const originalBefore = folderContents(originalFolder);
    const originalText = await (await documentText(harness, "Water cycle", "water-cycle.docx")).text();

    const response = await postSession(harness, {
      name: "Water cycle copy",
      directions: "Focus on ice.",
      files: [ice],
      copiedFrom: "Water cycle",
      keptFileNames: ["water-cycle.docx"],
    });
    await harness.whenIdle("Water cycle copy");

    expect(response.status).toBe(201);
    const view = await readView(harness, "Water cycle copy");
    expect(view.session).toMatchObject({
      id: "Water cycle copy",
      copiedFrom: "Water cycle",
      directions: "Focus on ice.",
      model: "claude-opus-5-5",
      files: [
        {
          name: "water-cycle.docx",
          type: "docx",
          path: "docs/water-cycle.docx",
          sha256: wordSha256,
          extractedPath: "docs/extracted/water-cycle.docx.md",
        },
        { name: "ice.txt", type: "txt", path: "docs/ice.txt", sha256: iceSha256 },
      ],
    });
    // The kept copy holds the original's bytes; the dropped Document never reaches the copy.
    const copyFolder = join(harness.folders.sessionsFolder, "Water cycle copy");
    expect(sha256Of(readFileSync(join(copyFolder, "docs", "water-cycle.docx")))).toBe(wordSha256);
    expect(readdirSync(join(copyFolder, "docs")).sort()).toEqual(["extracted", "ice.txt", "water-cycle.docx"]);
    expect(await (await documentText(harness, "Water cycle copy", "water-cycle.docx")).text()).toBe(originalText);
    // Fresh progress: a new Briefing in a new Claude conversation, back at the Briefing stage.
    const [, copyBrief] = harness.runner.requestsFor("brief");
    expect(copyBrief?.sdkSessionId).toBeUndefined();
    expect(copyBrief?.sessionFolder).toBe(copyFolder);
    expect(view.grill).toMatchObject({ stage: "briefing", rounds: [], ideaProgress: [], sideQuestions: [] });
    expect(view.grill.sdkSessionId).not.toBe((await readView(harness, "Water cycle")).grill.sdkSessionId);
    // The original is untouched, file for file.
    expect(folderContents(originalFolder)).toEqual(originalBefore);
  });

  it.each([
    [
      "a kept Document the original doesn't have",
      { files: [], keptFileNames: ["rain.pdf"] },
      400,
      "rain.pdf isn't a document of “Water cycle”.",
    ],
    [
      "a dropped file with the same content as a kept Document",
      { files: [{ name: "rain.md", content: "# Rain\nIt falls." }], keptFileNames: ["notes.md"] },
      400,
      "rain.md has the same content as notes.md.",
    ],
    ["every Document dropped and none added", { files: [], keptFileNames: [] }, 400, "Add at least one document."],
    ["an original that isn't there", { files: [ice], copiedFrom: "Nowhere" }, 404, "Session not found."],
    [
      "kept Documents without an original",
      { files: [], keptFileNames: ["notes.md"], copiedFrom: undefined },
      400,
      "Kept documents need the Session they were copied from.",
    ],
  ])("refuses %s, writing nothing", async (_, form, status, error) => {
    harness = await createTestApp();
    await original(harness);

    const response = await postSession(harness, { name: "Water cycle copy", copiedFrom: "Water cycle", ...form });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual(["Water cycle"]);
  });

  it("keeps a Document's name when a dropped file has the same name, renaming the dropped one", async () => {
    harness = await createTestApp();
    await original(harness);

    await postSession(harness, {
      name: "Water cycle copy",
      files: [{ name: "notes.md", content: "# Snow\nIt falls too." }],
      copiedFrom: "Water cycle",
      keptFileNames: ["notes.md"],
    });

    const { session } = await readView(harness, "Water cycle copy");
    expect(session.files.map(({ name }: { name: string }) => name)).toEqual(["notes.md", "notes (2).md"]);
    expect(session.files[0].sha256).toBe(notesSha256);
  });
});

const ice: DroppedFile = { name: "ice.txt", content: "Ice is frozen water." };
const iceSha256 = "c5f7346e321d26d968a43ea6ef3c91de54a342201f20efc86549754e88690925";

function documentText(app: TestApp, sessionId: string, fileName: string): Promise<Response> {
  return app.request(`/api/sessions/${encodeURIComponent(sessionId)}/documents/${fileName}?as=text`);
}

function sha256Of(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

// Every file in a folder, by its relative path, with its bytes as hex.
function folderContents(folder: string): Record<string, string> {
  const contents: Record<string, string> = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    contents[relative(folder, path)] = readFileSync(path).toString("hex");
  }
  return contents;
}
