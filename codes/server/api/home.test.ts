import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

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
  glossary: [],
};

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

const removedAt = "2026-10-20T09:00:00.000Z";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- home data is checked field by field
async function readHome(app: TestApp): Promise<any> {
  const response = await app.request("/api/sessions");
  expect(response.status).toBe(200);
  return response.json();
}

// A Session at Round 1, with Claude grading "Right." correct and anything else wrong.
async function inRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `R${request.context.round} Q${number}?` })),
  }));
  app.setReply("grade", (request) => {
    const verdict = request.context.answer === "Right." ? "correct" : "wrong";
    return {
      verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict })),
      feedback: `Graded ${verdict}.`,
      ...(verdict === "correct" ? {} : { quote }),
    };
  });
  await postSession(app, { name: "Water cycle", files: [water] });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

const quote = { text: "Rain runs down to the sea in rivers.", location: { file: "water.pdf", page: 4 } };

// Answers these Questions "Right.".
async function answerRound(app: TestApp, id: string, questionIds: string[]): Promise<void> {
  for (const questionId of questionIds) {
    const response = await sendCommand(app, id, { type: "answer", questionId, answer: "Right." });
    expect((await response.json()).error).toBeNull();
  }
}

describe("the home list", () => {
  it("lists a Session as reading while Claude writes its Briefing, then at its Briefing", async () => {
    harness = await createTestApp();
    const gate = gatedReply(briefReply);
    harness.setReply("brief", gate.reply);
    await postSession(harness, { name: "Water cycle", files: [water] });
    await gate.reached;

    const reading = await readHome(harness);

    expect(reading.sessions).toEqual([
      {
        id: "Water cycle",
        title: "Water cycle",
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        stage: "reading",
        roundCount: 0,
        understoodCount: 0,
        ideaCount: 0,
        lessonsDoneCount: 0,
        modes: ["grill"],
      },
    ]);
    expect(reading.damagedFolders).toEqual([]);

    gate.release();
    await harness.whenIdle("Water cycle");
    const briefed = await readHome(harness);
    expect(briefed.sessions).toMatchObject([{ id: "Water cycle", stage: "briefing", roundCount: 0, ideaCount: 5 }]);
  });

  it("counts the Rounds played and the ideas understood", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await answerRound(harness, id, ["r1q1", "r1q2", "r1q3", "r1q4", "r1q5"]);
    await sendCommand(harness, id, { type: "nextRound" });
    await answerRound(harness, id, ["r2q1", "r2q2", "r2q3", "r2q4", "r2q5"]);
    await sendCommand(harness, id, { type: "nextRound" });
    // Right at Apply makes an idea understood: two of the five.
    await answerRound(harness, id, ["r3q1", "r3q2"]);

    const home = await readHome(harness);

    expect(home.sessions).toMatchObject([
      { id: "Water cycle", stage: "active", roundCount: 3, understoodCount: 2, ideaCount: 5, modes: ["grill"] },
    ]);
  });

  it("puts the most recently changed Session first", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Older", files: [water] });
    await harness.whenIdle("Older");
    await postSession(harness, { name: "Newer", files: [{ name: "ice.md", content: "Ice." }] });
    await harness.whenIdle("Newer");
    expect((await readHome(harness)).sessions.map(({ id }: { id: string }) => id)).toEqual(["Newer", "Older"]);

    await sendCommand(harness, "Older", { type: "acceptBriefing" });

    expect((await readHome(harness)).sessions.map(({ id }: { id: string }) => id)).toEqual(["Older", "Newer"]);
  });

  it("leaves out a removed Session, whose folder name stays taken", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Kept", files: [water] });
    await postSession(harness, { name: "Gone", files: [water] });
    await harness.whenIdle("Kept");
    await harness.whenIdle("Gone");
    const record = join(harness.folders.sessionsFolder, "Gone", "session.json");
    writeFileSync(record, JSON.stringify({ ...JSON.parse(readFileSync(record, "utf8")), removedAt: removedAt }));

    const home = await readHome(harness);

    expect(home.sessions.map(({ id }: { id: string }) => id)).toEqual(["Kept"]);
    expect(home.damagedFolders).toEqual([]);
    expect([...home.takenNames].sort()).toEqual(["Gone", "Kept"]);
  });
});

describe("closing and reopening the app", () => {
  it("resumes a Session mid-Round where it was, in the same Claude conversation", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await answerRound(harness, id, ["r1q1", "r1q2"]);

    harness.restart();

    const home = await readHome(harness);
    expect(home.sessions).toMatchObject([{ id: "Water cycle", stage: "active", roundCount: 1 }]);
    const view = await readView(harness, id);
    expect(view).toMatchObject({ grill: { stage: "active", sdkSessionId: "scripted-conversation-1" }, busy: null });
    expect(view.grill.rounds[0].questions.map(({ answer }: { answer?: string }) => answer ?? null)).toEqual([
      "Right.",
      "Right.",
      null,
      null,
      null,
    ]);
    const gradesBefore = harness.runner.requestsFor("grade").length;

    await answerRound(harness, id, ["r1q3"]);

    const grades = harness.runner.requestsFor("grade");
    expect(grades).toHaveLength(gradesBefore + 1);
    expect(grades.at(-1)?.sdkSessionId).toBe("scripted-conversation-1");
    expect((await readView(harness, id)).grill.rounds[0].questions[2].verdicts).toEqual([
      { ideaId: "i3", verdict: "correct" },
    ]);
  });
});

describe("damaged folders", () => {
  it("lists every folder that can't be opened as a Session with its problem, and the good Sessions beside them", async () => {
    harness = await createTestApp();
    const sessions = harness.folders.sessionsFolder;
    for (const name of ["Good", "Not JSON", "Wrong shape", "Bad progress", "Moved"]) {
      await postSession(harness, { name, files: [water] });
      await harness.whenIdle(name);
    }
    mkdirSync(join(sessions, "No record"));
    mkdirSync(join(sessions, "a+b"));
    writeFileSync(join(sessions, "Not JSON", "session.json"), "{ not json");
    writeFileSync(join(sessions, "Wrong shape", "session.json"), '{"id": "Wrong shape"}');
    writeFileSync(join(sessions, "Bad progress", "grill", "grill.json"), "");
    const moved = join(sessions, "Moved", "session.json");
    writeFileSync(moved, JSON.stringify({ ...JSON.parse(readFileSync(moved, "utf8")), id: "Elsewhere" }));

    const home = await readHome(harness);

    expect(home.sessions.map(({ id }: { id: string }) => id)).toEqual(["Good"]);
    expect(home.damagedFolders).toEqual([
      { folder: "a+b", problem: "the folder name can't be a Session's name." },
      { folder: "Bad progress", problem: "grill/grill.json isn't JSON." },
      { folder: "Moved", problem: "session.json belongs to “Elsewhere”, not to this folder." },
      { folder: "No record", problem: "session.json is missing." },
      { folder: "Not JSON", problem: "session.json isn't JSON." },
      {
        folder: "Wrong shape",
        problem:
          "session.json doesn't fit the Session's records (title: Invalid input: expected string, received undefined).",
      },
    ]);
  });
});
