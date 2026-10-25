import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  claudeProjectsFolder,
  createTestApp,
  gatedReply,
  postSession,
  readEvents,
  readView,
  sendCommand,
  setLanguage,
  writeTranscripts,
  type TestApp,
} from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: [
    {
      title: "Evaporation",
      description: "The sun turns sea water into vapour.",
      sources: [{ file: "water.pdf", page: 1 }],
    },
    { title: "Condensation", description: "Vapour cools into clouds.", sources: [{ file: "water.pdf", page: 2 }] },
    { title: "Rain", description: "Clouds drop water as rain.", sources: [{ file: "water.pdf", page: 3 }] },
    { title: "Rivers", description: "Rain runs back to the sea.", sources: [{ file: "water.pdf", page: 4 }] },
    { title: "Ice", description: "Some water is stored as ice.", sources: [{ file: "water.pdf", page: 5 }] },
  ],
  glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
};

// A Session in Round 1 (Questions r1q1 to r1q5) with r1q1 answered right.
async function midRound(app: TestApp, name = "Water cycle"): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
  }));
  app.setReply("grade", (request) => ({
    verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict: "correct" })),
    feedback: "Right.",
  }));
  await postSession(app, { name, files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle(name);
  await sendCommand(app, name, { type: "acceptBriefing" });
  await sendCommand(app, name, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });
  return name;
}

function deleteSession(app: TestApp, sessionId: string, deleteFolder: boolean): Promise<Response> {
  return app.request(`/api/sessions/${encodeURIComponent(sessionId)}?deleteFolder=${deleteFolder}`, {
    method: "DELETE",
  });
}

function restore(app: TestApp, body: unknown): Promise<Response> {
  return app.request("/api/restore", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lists are checked field by field
async function readJson(app: TestApp, path: string): Promise<any> {
  const response = await app.request(path);
  expect(response.status).toBe(200);
  return response.json();
}

describe("deleting a Session with its folder", () => {
  it("removes the folder and Claude's projects folder for it, and frees the name", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    // The projects folder of `sessions\Water cycle`.
    const transcripts = claudeProjectsFolder(harness, "-sessions-Water-cycle");
    writeTranscripts(transcripts, ["scripted-conversation-1", "an-older-conversation"]);
    // Another Session's projects folder, `sessions\Water cycle 2`, stays.
    const sibling = claudeProjectsFolder(harness, "-sessions-Water-cycle-2");
    writeTranscripts(sibling, ["c9"]);
    writeFileSync(join(harness.folders.cacheDir, "cached.txt"), "converted text");

    const deleted = await deleteSession(harness, id, true);

    expect(deleted.status).toBe(204);
    expect(existsSync(join(harness.folders.sessionsFolder, id))).toBe(false);
    expect(existsSync(transcripts)).toBe(false);
    expect(existsSync(join(sibling, "c9.jsonl"))).toBe(true);
    expect(readFileSync(join(harness.folders.cacheDir, "cached.txt"), "utf8")).toBe("converted text");
    const home = await readJson(harness, "/api/sessions");
    expect(home.takenNames).toEqual([]);
    expect((await readJson(harness, "/api/removed-sessions")).sessions).toEqual([]);
    expect((await harness.request(`/api/sessions/${encodeURIComponent(id)}`)).status).toBe(404);
    expect((await restore(harness, { sessionId: id })).status).toBe(404);
  });

  it("can delete the folder of a Session already removed, and a new Session may take its name", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    await deleteSession(harness, id, false);

    expect((await deleteSession(harness, id, true)).status).toBe(204);
    const created = await postSession(harness, { name: id, files: [{ name: "tides.md", content: "# Tides" }] });

    expect(created.status).toBe(201);
    await harness.whenIdle(id);
    const view = await readView(harness, id);
    expect(view.error).toBeNull();
    expect(view.session.files.map(({ name }: { name: string }) => name)).toEqual(["tides.md"]);
  });

  it("answers 404 for an unknown Session and 400 for a deleteFolder that isn't true or false", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);

    const unknown = await deleteSession(harness, "Nope", true);
    const invalid = await harness.request(`/api/sessions/${encodeURIComponent(id)}?deleteFolder=yes`, {
      method: "DELETE",
    });

    expect(unknown.status).toBe(404);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "Invalid request." });
    expect(existsSync(join(harness.folders.sessionsFolder, id, "session.json"))).toBe(true);
  });
});

// A copy of a Session folder kept outside the Sessions folder, as a backup would be.
function backUp(app: TestApp, sessionId: string, backupName: string): string {
  const backup = join(dirname(app.folders.sessionsFolder), "backup", backupName);
  cpSync(join(app.folders.sessionsFolder, sessionId), backup, { recursive: true });
  return backup;
}

describe("restoring a Session from another folder", () => {
  it("copies it in under the folder's name with all its progress, and continues in a fresh Claude conversation", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const before = await readView(harness, id);
    expect(before.grill.sdkSessionId).toBe("scripted-conversation-1");
    const backup = backUp(harness, id, "Media granularity");

    const response = await restore(harness, { externalFolder: backup });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.session).toEqual({ ...before.session, id: "Media granularity" });
    const { sdkSessionId: _dropped, ...progress } = before.grill;
    expect(view.grill).toEqual(progress);
    const copy = join(harness.folders.sessionsFolder, "Media granularity");
    expect(readFileSync(join(copy, "docs", "water.pdf"), "utf8")).toBe("%PDF-1.4 water");
    expect(readFileSync(join(copy, "GLOSSARY.md"), "utf8")).toBe(readFileSync(join(backup, "GLOSSARY.md"), "utf8"));
    expect(JSON.parse(readFileSync(join(backup, "grill", "grill.json"), "utf8")).sdkSessionId).toBe(
      "scripted-conversation-1",
    );
    expect((await readJson(harness, "/api/sessions")).sessions.map(({ id }: { id: string }) => id)).toEqual([
      "Media granularity",
      "Water cycle",
    ]);

    harness.setReply("hint", () => ({ hint: "Think of the sun." }));
    await sendCommand(harness, "Media granularity", { type: "hint", questionId: "r1q2" });
    const hint = harness.runner.requestsFor("hint")[0];
    expect(hint?.sdkSessionId).toBeUndefined();
    expect(hint?.sessionFolder).toBe(copy);
    expect(hint?.prompt.split("\n")[0]).toBe("This conversation continues an existing session.");
  });

  it("brings a removed Session's backup back as not removed", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    await deleteSession(harness, id, false);
    const backup = backUp(harness, id, "Water cycle");
    await deleteSession(harness, id, true);

    const response = await restore(harness, { externalFolder: backup });

    expect(response.status).toBe(200);
    expect((await response.json()).session.removedAt).toBeUndefined();
    expect((await readJson(harness, "/api/sessions")).sessions.map(({ id }: { id: string }) => id)).toEqual([
      "Water cycle",
    ]);
  });

  it.each<[string, (backup: string) => void, string]>([
    ["has no session.json", (backup) => rmSync(join(backup, "session.json")), "session.json is missing."],
    [
      "has a session.json that isn't JSON",
      (backup) => writeFileSync(join(backup, "session.json"), "{"),
      "session.json isn't JSON.",
    ],
    [
      "has a session.json that doesn't fit",
      (backup) => writeFileSync(join(backup, "session.json"), JSON.stringify({ id: "Water cycle" })),
      "session.json doesn't fit the Session's records (title: Invalid input: expected string, received undefined).",
    ],
    [
      "has a grill.json that doesn't fit",
      (backup) => writeFileSync(join(backup, "grill", "grill.json"), JSON.stringify({ stage: "playing" })),
      'grill/grill.json doesn\'t fit the Session\'s records (stage: Invalid option: expected one of "briefing"|"active"|"final"|"finished").',
    ],
    ["lacks a Document", (backup) => rmSync(join(backup, "docs", "water.pdf")), "docs/water.pdf is missing."],
  ])("refuses a folder that %s, copying nothing", async (_, damage, problem) => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const backup = backUp(harness, id, "Media granularity");
    damage(backup);

    const response = await restore(harness, { externalFolder: backup });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: `That folder isn't a Session that can be restored: ${problem}` });
    expect(existsSync(join(harness.folders.sessionsFolder, "Media granularity"))).toBe(false);
  });

  it.each<[string, (app: TestApp) => string, string]>([
    [
      "whose name is taken",
      (app) => backUp(app, "Water cycle", "water CYCLE"),
      "A Session called “Water cycle” already exists in this folder.",
    ],
    [
      "whose name can't be a Session's",
      (app) => backUp(app, "Water cycle", "Water+cycle"),
      "The folder name “Water+cycle” can't be a Session's name. Use only letters, digits, spaces and - _ . · ( )",
    ],
    [
      "that doesn't exist",
      (app) => join(dirname(app.folders.sessionsFolder), "nowhere"),
      "There's no folder at “<root>\\nowhere”.",
    ],
    [
      "given by a relative path",
      () => join("backup", "Water cycle"),
      "Give the folder's full path, e.g. D:\\backup\\Media granularity",
    ],
  ])("refuses a folder %s", async (_, folderOf, error) => {
    harness = await createTestApp();
    await midRound(harness);
    const root = dirname(harness.folders.sessionsFolder);

    const response = await restore(harness, { externalFolder: folderOf(harness) });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: error.replace("<root>", root) });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual(["Water cycle"]);
  });

  it.each<[string, string, string]>([
    ["whose name is taken", "water CYCLE", "这个文件夹里已经有名为“Water cycle”的会话了。"],
    [
      "whose name can't be a Session's",
      "Water+cycle",
      "文件夹名“Water+cycle”不能用作会话名称。只能使用字母、汉字、数字、空格以及 - _ . · ( )",
    ],
  ])("refuses a folder %s in Chinese with 中文", async (_, backupName, error) => {
    harness = await createTestApp();
    await midRound(harness);
    const backup = backUp(harness, "Water cycle", backupName);
    await setLanguage(harness, "zh");

    const response = await restore(harness, { externalFolder: backup });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual(["Water cycle"]);
  });
});

describe("deleting a Session but keeping its folder", () => {
  it("hides it from the home, lists it as removed, and Restore brings it back with all its progress", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const before = await readView(harness, id);

    const deleted = await deleteSession(harness, id, false);

    expect(deleted.status).toBe(204);
    expect(existsSync(join(harness.folders.sessionsFolder, id, "session.json"))).toBe(true);
    const home = await readJson(harness, "/api/sessions");
    expect(home.sessions).toEqual([]);
    expect(home.takenNames).toEqual(["Water cycle"]);
    const removed = await readJson(harness, "/api/removed-sessions");
    expect(removed.sessions).toEqual([
      {
        id: "Water cycle",
        title: "Water cycle",
        createdAt: before.session.createdAt,
        updatedAt: before.session.updatedAt,
        stage: "active",
        roundCount: 1,
        understoodCount: 0,
        ideaCount: 5,
        lessonsDoneCount: 0,
        modes: ["grill"],
        removedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      },
    ]);

    const restored = await restore(harness, { sessionId: id });

    expect(restored.status).toBe(200);
    const view = await restored.json();
    expect(view.session).toEqual(before.session);
    expect(view.grill).toEqual(before.grill);
    expect((await readJson(harness, "/api/sessions")).sessions.map(({ id }: { id: string }) => id)).toEqual([
      "Water cycle",
    ]);
    expect((await readJson(harness, "/api/removed-sessions")).sessions).toEqual([]);
  });

  it("cancels the grade in flight first, without an error, and ends the events stream with removed", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const before = await readView(harness, id);
    const events = readEvents(await harness.request(`/api/sessions/${encodeURIComponent(id)}/events`));
    expect((await events.next()).type).toBe("view");
    const gate = gatedReply({
      verdicts: [{ ideaId: "i2", verdict: "correct" }],
      feedback: "Right.",
      newGlossaryTerms: [{ term: "Cloud", definition: "Drops in the sky." }],
    });
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Vapour cools." });
    await gate.reached;
    const deleted = await deleteSession(harness, id, false);
    gate.release();

    expect(deleted.status).toBe(204);
    // The Session is gone by the time the cancelled Answer is answered.
    expect((await grading).status).toBe(404);
    const seen = [await events.next()];
    while (seen.at(-1)?.type !== "removed") seen.push(await events.next());
    expect(await events.ended()).toBe(true);
    const restored = await (await restore(harness, { sessionId: id })).json();
    expect(restored.error).toBeNull();
    expect(restored.busy).toBeNull();
    expect(restored.grill).toEqual(before.grill);
    expect(restored.session.glossary).toEqual(before.session.glossary);
  });

  it("refuses to show or change a removed Session until it is restored", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    await deleteSession(harness, id, false);

    const responses = [
      await harness.request(`/api/sessions/${encodeURIComponent(id)}`),
      await sendCommand(harness, id, { type: "hint", questionId: "r1q2" }),
      await harness.request(`/api/sessions/${encodeURIComponent(id)}/events`),
      await harness.request(`/api/sessions/${encodeURIComponent(id)}/copy-prefill`),
      await harness.request(`/api/sessions/${encodeURIComponent(id)}/documents/water.pdf`),
    ];

    expect(responses.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
    expect(await responses[0]?.json()).toEqual({ error: "Session not found." });
    expect(harness.runner.requestsFor("hint")).toHaveLength(0);
  });
});
