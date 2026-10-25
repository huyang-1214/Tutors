import { cpSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  claudeProjectsFolder,
  createTestApp,
  gatedReply,
  postSession,
  readView,
  sendCommand,
  writeTranscripts,
  type TestApp,
} from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

// Grill in its first Round (conversation 1), then Learn with a Lesson (conversation 2).
async function bothModes(app: TestApp): Promise<void> {
  await postSession(app, { name: "Water cycle", files: [water] });
  await app.whenIdle("Water cycle");
  await send(app, { type: "acceptBriefing" });
  await send(app, { type: "learnStart" });
  await send(app, { type: "learnAcceptBriefing" });
}

const sessionFolder = (app: TestApp) => join(app.folders.sessionsFolder, "Water cycle");

describe("Learn's Start over", () => {
  it("goes back to the Briefing with no Claude call, deleting Learn's files and conversation, and leaves Grill alone", async () => {
    harness = await createTestApp();
    await bothModes(harness);
    const before = await readView(harness, "Water cycle");
    expect(before.learn.sdkSessionId).toBe("scripted-conversation-2");
    const transcripts = claudeProjectsFolder(harness, "-sessions-Water-cycle");
    writeTranscripts(transcripts, ["scripted-conversation-1", "scripted-conversation-2"]);
    const asked = harness.runner.requests.length;

    await send(harness, { type: "learnStartOver" });

    const view = await readView(harness, "Water cycle");
    expect(view.learn).toEqual({ stage: "briefing", lessons: [], sideQuestions: [] });
    expect(view.grill).toEqual(before.grill);
    expect(view.session.ideas).toEqual(before.session.ideas);
    expect(view.session.glossary).toEqual(before.session.glossary);
    expect(harness.runner.requests).toHaveLength(asked);
    expect(existsSync(join(sessionFolder(harness), "learn", "lessons"))).toBe(false);
    expect(existsSync(join(transcripts, "scripted-conversation-2.jsonl"))).toBe(false);
    expect(existsSync(join(transcripts, "scripted-conversation-1.jsonl"))).toBe(true);
  });

  it("cancels a Lesson Claude is writing, so it never lands", async () => {
    harness = await createTestApp();
    await bothModes(harness);
    const gate = gatedReply({});
    harness.setReply("lesson", gate.reply);
    const writing = sendCommand(harness, "Water cycle", { type: "openLesson" });
    await gate.reached;

    await sendCommand(harness, "Water cycle", { type: "learnStartOver" });
    gate.release();
    await writing;
    await harness.whenIdle("Water cycle");

    const view = await readView(harness, "Water cycle");
    expect(view.learn).toEqual({ stage: "briefing", lessons: [], sideQuestions: [] });
    expect(view.error).toBeNull();
  });

  it("lets Learn start again in a new conversation that begins with /teach", async () => {
    harness = await createTestApp();
    await bothModes(harness);
    await send(harness, { type: "learnStartOver" });

    await send(harness, { type: "learnAcceptBriefing" });

    const lesson = harness.runner.requestsFor("lesson").at(-1);
    expect(lesson?.sdkSessionId).toBeUndefined();
    expect(lesson?.prompt.startsWith("/teach Step: lesson for key idea i1.")).toBe(true);
  });

  it("is refused before Learn starts", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    const response = await send(harness, { type: "learnStartOver" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Learn hasn't started yet." });
  });
});

describe("Learn through Delete, Restore and restart", () => {
  it("comes back with its Lessons after a Delete that keeps the folder, and a Restore", async () => {
    harness = await createTestApp();
    await bothModes(harness);
    const before = (await readView(harness, "Water cycle")).learn;

    await harness.request("/api/sessions/Water%20cycle?deleteFolder=false", { method: "DELETE" });
    await harness.request("/api/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: "Water cycle" }),
    });

    expect((await readView(harness, "Water cycle")).learn).toEqual(before);
  });

  it("resumes the same conversation after a restart", async () => {
    harness = await createTestApp();
    await bothModes(harness);

    harness.restart();
    await send(harness, { type: "openLesson" });

    expect(harness.runner.requestsFor("lesson").at(-1)?.sdkSessionId).toBe("scripted-conversation-2");
  });

  it("continues in a fresh conversation after a restore from another folder, with its saved pages", async () => {
    harness = await createTestApp();
    await bothModes(harness);
    const backup = join(dirname(harness.folders.sessionsFolder), "backup", "Media granularity");
    cpSync(sessionFolder(harness), backup, { recursive: true });

    await harness.request("/api/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ externalFolder: backup }),
    });
    await sendCommand(harness, "Media granularity", { type: "openLesson" });
    await harness.whenIdle("Media granularity");

    const lesson = harness.runner.requestsFor("lesson").at(-1);
    expect(lesson?.sdkSessionId).toBeUndefined();
    expect(lesson?.prompt.startsWith("/teach Step: lesson for key idea i2.")).toBe(true);
    const copy = join(harness.folders.sessionsFolder, "Media granularity");
    const firstPage = (await readView(harness, "Media granularity")).learn.lessons[0].fileName;
    expect(existsSync(join(copy, "learn", "lessons", firstPage))).toBe(true);
  });
});
