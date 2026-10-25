import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
    { title: "Rain", description: "Clouds drop water as rain.", sources: [{ file: "notes.md", heading: "Rain" }] },
    { title: "Rivers", description: "Rain runs back to the sea.", sources: [{ file: "water.pdf", page: 4 }] },
    { title: "Ice", description: "Some water is stored as ice.", sources: [{ file: "water.pdf", page: 5 }] },
  ],
  glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
};

const gradeReply = {
  verdicts: [{ ideaId: "i1", verdict: "correct" }],
  feedback: "Right.",
  newGlossaryTerms: [{ term: "Sun", definition: "The star we orbit." }],
};

// A Session in Round 1 (Questions r1q1 to r1q5), with r1q1 answered, a Side question asked and a Summary so far
// written, so Grill has every kind of progress.
async function midRound(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
  }));
  app.setReply("grade", () => gradeReply);
  app.setReply("sideQuestion", () => ({ answer: "Clouds are drops.", isHint: false }));
  app.setReply("summarize", (request) => ({
    overview: "Going well.",
    takeaways: request.context.ideas.map(({ id }) => ({ ideaId: id, takeaway: `Remember ${id}.` })),
  }));
  await postSession(app, {
    name: "Water cycle",
    directions: "Focus on rain.",
    files: [
      { name: "water.pdf", content: "%PDF-1.4 water" },
      { name: "notes.md", content: "# Rain\nIt falls." },
    ],
  });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  await sendCommand(app, "Water cycle", { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });
  await sendCommand(app, "Water cycle", { type: "sideQuestion", question: "What are clouds?" });
  await sendCommand(app, "Water cycle", { type: "writeSummary" });
  return "Water cycle";
}

// Claude's transcripts of the Session's conversations, in the projects folder named after the Session folder's path
// with every character other than a letter or digit made "-". Claude may write it in another case, as Windows
// doesn't mind.
function transcriptsFolder(app: TestApp, sessionId: string): string {
  const derived = join(app.folders.sessionsFolder, sessionId).replace(/[^a-zA-Z0-9]/g, "-");
  return join(app.folders.claudeConfigDir, "projects", derived.toLowerCase());
}

function writeTranscripts(app: TestApp, sessionId: string, conversationIds: string[]): string {
  const folder = transcriptsFolder(app, sessionId);
  for (const id of conversationIds) {
    mkdirSync(join(folder, id), { recursive: true });
    writeFileSync(join(folder, `${id}.jsonl`), "{}\n");
    writeFileSync(join(folder, id, "subagent.jsonl"), "{}\n");
  }
  return folder;
}

const cleanBriefing = { stage: "briefing", ideaProgress: [], rounds: [], sideQuestions: [] };

describe("starting Grill over mid-Round", () => {
  it("cancels the grade in flight without an error and leaves a clean Briefing, the transcript gone", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const before = await readView(harness, id);
    expect(before.grill.sdkSessionId).toBe("scripted-conversation-1");
    const transcripts = writeTranscripts(harness, id, ["scripted-conversation-1", "another-conversation"]);
    const summaryFile = join(harness.folders.sessionsFolder, id, "grill", "summary.md");
    expect(existsSync(summaryFile)).toBe(true);
    const gate = gatedReply({ ...gradeReply, newGlossaryTerms: [{ term: "Cloud", definition: "Drops in the sky." }] });
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Vapour cools." });
    await gate.reached;
    const startOver = await sendCommand(harness, id, { type: "startOver" });
    gate.release();

    expect(startOver.status).toBe(200);
    expect((await grading).status).toBe(200);
    const view = await startOver.json();
    expect(view.error).toBeNull();
    expect(view.busy).toBeNull();
    expect(view.grill).toEqual(cleanBriefing);
    await harness.whenIdle(id);
    harness.restart();
    const after = await readView(harness, id);
    expect(after.error).toBeNull();
    expect(after.grill).toEqual(cleanBriefing);
    // The cancelled grade's new term never lands.
    expect(after.session.glossary).toEqual(before.session.glossary);
    expect(after.session.ideas).toEqual(before.session.ideas);
    expect(after.session.directions).toBe("Focus on rain.");
    expect(after.session.briefing).toEqual({ summary: "Water moves between sea, sky and land." });
    expect(after.session.files).toEqual(before.session.files);
    expect(existsSync(summaryFile)).toBe(false);
    expect(existsSync(join(transcripts, "scripted-conversation-1.jsonl"))).toBe(false);
    expect(existsSync(join(transcripts, "scripted-conversation-1"))).toBe(false);
    expect(existsSync(join(transcripts, "another-conversation.jsonl"))).toBe(true);
    expect(existsSync(join(transcripts, "another-conversation", "subagent.jsonl"))).toBe(true);
  });

  it("drops Grill's queued commands but runs the queued glossary edit", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const gate = gatedReply(gradeReply);
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Vapour cools." });
    await gate.reached;
    const hinting = sendCommand(harness, id, { type: "hint", questionId: "r1q3" });
    const editing = sendCommand(harness, id, {
      type: "editGlossaryTerm",
      term: "Vapour",
      newTerm: "Water vapour",
      definition: "Water as a gas.",
    });
    const startOver = sendCommand(harness, id, { type: "startOver" });
    gate.release();
    const responses = await Promise.all([grading, hinting, editing, startOver]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    const view = await readView(harness, id);
    expect(view.error).toBeNull();
    expect(view.grill).toEqual(cleanBriefing);
    expect(view.session.glossary).toEqual([
      { term: "Water vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } },
      { term: "Sun", definition: "The star we orbit." },
    ]);
    expect(harness.runner.requestsFor("hint")).toHaveLength(0);
  });
});

describe("after Start over", () => {
  it("goes back to the Briefing without a Claude call, and the next call starts a fresh conversation with its context", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    const callsBefore = harness.runner.requests.length;

    await sendCommand(harness, id, { type: "startOver" });
    expect(harness.runner.requests).toHaveLength(callsBefore);
    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(view.error).toBeNull();
    expect(view.grill.rounds.map(({ number }: { number: number }) => number)).toEqual([1]);
    expect(view.grill.sdkSessionId).toBe("scripted-conversation-2");
    const request = harness.runner.requestsFor("buildRound")[1];
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.prompt).toBe(
      [
        "This conversation continues an existing session.",
        "Directions from the learner: Focus on rain.",
        "Documents:",
        "- water.pdf: docs/water.pdf",
        "- notes.md: docs/notes.md",
        "Key ideas:",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "- i2: Condensation. Vapour cools into clouds.",
        "- i3: Rain. Clouds drop water as rain.",
        "- i4: Rivers. Rain runs back to the sea.",
        "- i5: Ice. Some water is stored as ice.",
        "Step: round 1.",
        "Write exactly one question per numbered slot, at its level.",
        "Where an idea was asked before (listed under it), come at it from a new angle: a different question, never the earlier one reworded.",
        "1. Warm-up, level 1",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "2. Warm-up, level 1",
        "- i2: Condensation. Vapour cools into clouds.",
        "3. Warm-up, level 1",
        "- i3: Rain. Clouds drop water as rain.",
        "4. Warm-up, level 1",
        "- i4: Rivers. Rain runs back to the sea.",
        "5. Warm-up, level 1",
        "- i5: Ice. Some water is stored as ice.",
        "Glossary so far: Vapour, Sun. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Return the questions with their slot number and text.",
      ].join("\n"),
    );
  });

  it("keeps wait-what's command first when Simplify starts the fresh conversation", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    await sendCommand(harness, id, { type: "startOver" });
    harness.setReply("simplify", () => ({ simpler: "Water goes round." }));

    await sendCommand(harness, id, { type: "simplify", target: { kind: "briefing" } });

    const request = harness.runner.requestsFor("simplify")[0];
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.prompt).toBe(
      [
        '/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":',
        "",
        "Water moves between sea, sky and land.",
        "",
        "This conversation continues an existing session.",
        "Directions from the learner: Focus on rain.",
        "Documents:",
        "- water.pdf: docs/water.pdf",
        "- notes.md: docs/notes.md",
        "Key ideas:",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "- i2: Condensation. Vapour cools into clouds.",
        "- i3: Rain. Clouds drop water as rain.",
        "- i4: Rivers. Rain runs back to the sea.",
        "- i5: Ice. Some water is stored as ice.",
      ].join("\n"),
    );
  });

  it("can start over again at once, which changes nothing", async () => {
    harness = await createTestApp();
    const id = await midRound(harness);
    await sendCommand(harness, id, { type: "startOver" });

    const response = await sendCommand(harness, id, { type: "startOver" });

    expect(response.status).toBe(200);
    expect((await response.json()).grill).toEqual(cleanBriefing);
  });
});
