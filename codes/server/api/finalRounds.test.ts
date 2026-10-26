import { existsSync, readFileSync } from "node:fs";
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
  glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
};

const quote = { text: "Rain runs down to the sea in rivers.", location: { file: "water.pdf", page: 4 } };

// A Session at Round 1, with Claude grading by the Answer's first word: "Right" is correct, "Half" partial, anything
// else wrong. Each Round's Questions say which Round and slot they are.
async function inRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `R${request.context.round} Q${number}?` })),
  }));
  app.setReply("grade", (request) => {
    const verdict = request.context.answer.startsWith("Right")
      ? "correct"
      : request.context.answer.startsWith("Half")
        ? "partial"
        : "wrong";
    return {
      verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict })),
      feedback: `Graded ${verdict}.`,
      ...(verdict === "correct" ? {} : { quote }),
    };
  });
  await postSession(app, {
    name: "Water cycle",
    directions: "For a geography exam.",
    files: [{ name: "water.pdf", content: "%PDF-1.4 water" }],
  });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

// Answers every Question of the latest Round with the same reply and returns the view after the last.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views are checked field by field
async function answerRound(app: TestApp, id: string, answers: (questionId: string) => string): Promise<any> {
  const view = await (await app.request(`/api/sessions/${encodeURIComponent(id)}`)).json();
  let last = view;
  for (const { id: questionId } of view.grill.rounds.at(-1).questions) {
    last = await (await sendCommand(app, id, { type: "answer", questionId, answer: answers(questionId) })).json();
  }
  return last;
}

// Three Rounds answered right take every idea from Warm-up to understood at Grill level.
async function everyIdeaUnderstood(app: TestApp): Promise<string> {
  const id = await inRoundOne(app);
  await answerRound(app, id, () => "Right.");
  await sendCommand(app, id, { type: "nextRound" });
  await answerRound(app, id, () => "Right.");
  await sendCommand(app, id, { type: "nextRound" });
  await answerRound(app, id, () => "Right.");
  return id;
}

// One takeaway per idea Claude was asked about, saying which idea it is.
function summaryReply(app: TestApp, overview = "You know the sun's part; revisit rain."): void {
  app.setReply("summarize", (request) => ({
    overview,
    takeaways: request.context.ideas.map(({ id, title }) => ({ ideaId: id, takeaway: `Remember ${title}.` })),
  }));
}

describe("the Summary so far", () => {
  it("is written from the progress now, and Grill carries on", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Right: the sun heats the sea." });
    await sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Half: it cools." });
    await sendCommand(harness, id, { type: "answer", questionId: "r1q3", answer: "Snow." });
    summaryReply(harness);

    const response = await sendCommand(harness, id, { type: "writeSummary" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.stage).toBe("active");
    expect(view.grill.rounds).toHaveLength(1);
    expect(view.grill.summary).toEqual({
      overview: "You know the sun's part; revisit rain.",
      takeaways: [
        { ideaId: "i1", takeaway: "Remember Evaporation." },
        { ideaId: "i2", takeaway: "Remember Condensation." },
        { ideaId: "i3", takeaway: "Remember Rain." },
        { ideaId: "i4", takeaway: "Remember Rivers." },
        { ideaId: "i5", takeaway: "Remember Ice." },
      ],
    });
    const [request] = harness.runner.requestsFor("summarize");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      finished: false,
      ideas: [
        { id: "i1", title: "Evaporation", status: "partial" },
        { id: "i2", title: "Condensation", status: "partial" },
        { id: "i3", title: "Rain", status: "missed" },
        { id: "i4", title: "Rivers", status: "unseen" },
        { id: "i5", title: "Ice", status: "unseen" },
      ],
    });
    expect(request?.prompt).toBe(
      [
        "Step: summary. Grill is still going: this is a summary so far, and the learner will carry on; unseen ideas haven't been questioned yet.",
        "Directions from the learner: For a geography exam.",
        "- i1: Evaporation. The sun turns sea water into vapour. Status: partial.",
        "- i2: Condensation. Vapour cools into clouds. Status: partial.",
        "- i3: Rain. Clouds drop water as rain. Status: missed.",
        "- i4: Rivers. Rain runs back to the sea. Status: unseen.",
        "- i5: Ice. Some water is stored as ice. Status: unseen.",
        "Return an overview (2 to 4 sentences: where the learner stands and what to revisit) and one takeaway per key idea: one line on what to remember about it.",
      ].join("\n"),
    );
  });

  it("is also rendered as Markdown in the Session's Grill folder", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const summaryFile = join(harness.folders.sessionsFolder, id, "grill", "summary.md");
    harness.setReply("hint", () => ({ hint: "Think of a cold glass." }));
    harness.setReply("explain", () => ({ explanation: "Vapour cools into clouds.", quote }));
    await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Right: the sun heats the sea." });
    await sendCommand(harness, id, { type: "hint", questionId: "r1q2" });
    await sendCommand(harness, id, { type: "giveUp", questionId: "r1q2" });
    await sendCommand(harness, id, { type: "answer", questionId: "r1q3", answer: "Snow." });
    expect(existsSync(summaryFile)).toBe(false);
    summaryReply(harness);

    await sendCommand(harness, id, { type: "writeSummary" });

    expect(readFileSync(summaryFile, "utf8")).toBe(
      [
        "# Water cycle · 📝 Summary so far",
        "",
        "## Directions",
        "",
        "For a geography exam.",
        "",
        "## Overview",
        "",
        "You know the sun's part; revisit rain.",
        "",
        "## Key ideas",
        "",
        "- 🟡 **Evaporation** (partial · Explain): Remember Evaporation.",
        "- ❌ **Condensation** (missed · Warm-up): Remember Condensation.",
        "- ❌ **Rain** (missed · Warm-up): Remember Rain.",
        "- ⬜ **Rivers** (unseen · Warm-up): Remember Rivers.",
        "- ⬜ **Ice** (unseen · Warm-up): Remember Ice.",
        "",
        "## Mistakes and corrections",
        "",
        "### Round 1, Q2 · Condensation",
        "",
        "**Question:** R1 Q2?",
        "",
        "**Your answer:** — I don't know —",
        "",
        "**Correction:** Vapour cools into clouds.",
        "",
        "> Rain runs down to the sea in rivers.",
        "",
        "_Source_: water.pdf, page 4",
        "",
        "### Round 1, Q3 · Rain",
        "",
        "**Question:** R1 Q3?",
        "",
        "**Your answer:** Snow.",
        "",
        "**Correction:** Graded wrong.",
        "",
        "> Rain runs down to the sea in rivers.",
        "",
        "_Source_: water.pdf, page 4",
        "",
        "## Glossary",
        "",
        "**Vapour**:",
        "Water as a gas.",
        "_Source_: water.pdf, page 1",
        "",
        "## Question and answer history",
        "",
        "### Round 1 · 5 questions",
        "",
        "**Q1** (Warm-up · Evaporation): R1 Q1?",
        "",
        "Answer: Right: the sun heats the sea.",
        "",
        "Correct",
        "",
        "**Q2** (Warm-up · Condensation): R1 Q2?",
        "",
        "Answer: — I don't know —",
        "",
        "Gave up · 1 hint",
        "",
        "**Q3** (Warm-up · Rain): R1 Q3?",
        "",
        "Answer: Snow.",
        "",
        "Not quite",
        "",
        "**Q4** (Warm-up · Rivers): R1 Q4?",
        "",
        "Answer: — not answered yet —",
        "",
        "**Q5** (Warm-up · Ice): R1 Q5?",
        "",
        "Answer: — not answered yet —",
        "",
        "## Side questions",
        "",
        "None.",
        "",
      ].join("\n"),
    );
  });

  it("replaces an older Summary", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    summaryReply(harness, "First look.");
    await sendCommand(harness, id, { type: "writeSummary" });
    summaryReply(harness, "Second look.");

    const view = await (await sendCommand(harness, id, { type: "writeSummary" })).json();

    expect(view.grill.summary.overview).toBe("Second look.");
  });

  it("says it is writing the summary while Claude works", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const gate = gatedReply({
      overview: "So far.",
      takeaways: [1, 2, 3, 4, 5].map((n) => ({ ideaId: `i${n}`, takeaway: "T." })),
    });
    harness.setReply("summarize", gate.reply);

    const writing = sendCommand(harness, id, { type: "writeSummary" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "writeSummary" },
      message: "Writing your summary…",
    });
    gate.release();
    await writing;
  });

  it("is retried once when Claude leaves out an idea's takeaway, or gives one twice", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const replies = [
      { overview: "So far.", takeaways: [1, 2, 3, 4, 4].map((n) => ({ ideaId: `i${n}`, takeaway: "T." })) },
      { overview: "So far.", takeaways: [1, 2, 3, 4, 5].map((n) => ({ ideaId: `i${n}`, takeaway: "T." })) },
    ];
    harness.setReply("summarize", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "writeSummary" })).json();

    expect(view.error).toBeNull();
    expect(view.grill.summary.takeaways.map(({ ideaId }: { ideaId: string }) => ideaId)).toEqual([
      "i1",
      "i2",
      "i3",
      "i4",
      "i5",
    ]);
    const [, retry] = harness.runner.requestsFor("summarize");
    expect(retry?.prompt).toContain(
      "Your previous reply was rejected: give one takeaway for each of i1, i2, i3, i4, i5, once each (got i1, i2, i3, i4, i4).",
    );
  });

  it("is refused at the Briefing with a rule error, before any Claude call", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");

    const response = await sendCommand(harness, "Water cycle", { type: "writeSummary" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Start Grill from the Briefing first." });
    expect(harness.runner.requestsFor("summarize")).toHaveLength(0);
  });
});

describe("the Final round", () => {
  it("connects the understood ideas two or three at a time, at Grill level", async () => {
    harness = await createTestApp();
    const id = await everyIdeaUnderstood(harness);

    const view = await (await sendCommand(harness, id, { type: "nextRound" })).json();

    expect(view.error).toBeNull();
    expect(view.grill.stage).toBe("final");
    expect(view.grill.rounds[3]).toEqual({
      number: 4,
      kind: "final",
      questions: [
        { id: "r4q1", text: "R4 Q1?", ideaIds: ["i1", "i2", "i3"], level: 4, hints: [], gaveUp: false },
        { id: "r4q2", text: "R4 Q2?", ideaIds: ["i4", "i5"], level: 4, hints: [], gaveUp: false },
      ],
    });
    const request = harness.runner.requestsFor("buildRound").at(-1);
    expect(request?.context).toEqual({
      round: 4,
      kind: "final",
      slots: [
        {
          number: 1,
          level: 4,
          formats: ["open"],
          ideas: [
            { id: "i1", title: "Evaporation", sources: [{ file: "water.pdf", page: 1 }] },
            { id: "i2", title: "Condensation", sources: [{ file: "water.pdf", page: 2 }] },
            { id: "i3", title: "Rain", sources: [{ file: "water.pdf", page: 3 }] },
          ],
        },
        {
          number: 2,
          level: 4,
          formats: ["open"],
          ideas: [
            { id: "i4", title: "Rivers", sources: [{ file: "water.pdf", page: 4 }] },
            { id: "i5", title: "Ice", sources: [{ file: "water.pdf", page: 5 }] },
          ],
        },
      ],
    });
    const lines = request?.prompt.split("\n") ?? [];
    expect(lines.slice(0, 5)).toEqual([
      "Step: final round 4.",
      "Write exactly one question per numbered slot. Each is at Grill level and needs every idea in its slot together: connect them, compare them, or argue a trade-off between them.",
      "Where an idea was asked before (listed under it), come at it from a new angle: a different question, never the earlier one reworded.",
      "1. Grill, level 4",
      "Format: open.",
    ]);
    expect(lines).toContain("2. Grill, level 4");
    expect(lines).toContain('Asked before on i5: "R3 Q5?". Answer: "Right." (correct).');
  });

  it("failed sends the failed ideas back to normal Rounds at Apply; passed later, it finishes Grill and writes the Summary", async () => {
    harness = await createTestApp();
    const id = await everyIdeaUnderstood(harness);
    summaryReply(harness, "Well done: you can connect every idea.");
    await sendCommand(harness, id, { type: "nextRound" });

    // Round 4, the Final round: i1 to i3 right, i4 and i5 only half right.
    const failed = await answerRound(harness, id, (questionId) => (questionId === "r4q1" ? "Right." : "Half."));

    expect(failed.grill.stage).toBe("active");
    expect(failed.grill.ideaProgress).toEqual([
      { ideaId: "i1", status: "understood", level: 4 },
      { ideaId: "i2", status: "understood", level: 4 },
      { ideaId: "i3", status: "understood", level: 4 },
      { ideaId: "i4", status: "partial", level: 3 },
      { ideaId: "i5", status: "partial", level: 3 },
    ]);
    const repair = await (await sendCommand(harness, id, { type: "nextRound" })).json();
    expect(repair.grill.rounds[4]).toMatchObject({
      number: 5,
      kind: "normal",
      questions: [
        { id: "r5q1", ideaIds: ["i4"], level: 3 },
        { id: "r5q2", ideaIds: ["i5"], level: 3 },
      ],
    });
    await answerRound(harness, id, () => "Right.");

    // Round 6, a new series of Final rounds covering every idea again, passed.
    const final = await (await sendCommand(harness, id, { type: "nextRound" })).json();
    expect(final.grill.stage).toBe("final");
    expect(final.grill.rounds[5].questions.map(({ ideaIds }: { ideaIds: string[] }) => ideaIds)).toEqual([
      ["i1", "i2", "i3"],
      ["i4", "i5"],
    ]);
    const finished = await answerRound(harness, id, () => "Right.");

    expect(finished.error).toBeNull();
    expect(finished.busy).toBeNull();
    expect(finished.grill.stage).toBe("finished");
    expect(finished.grill.summary).toEqual({
      overview: "Well done: you can connect every idea.",
      takeaways: [
        { ideaId: "i1", takeaway: "Remember Evaporation." },
        { ideaId: "i2", takeaway: "Remember Condensation." },
        { ideaId: "i3", takeaway: "Remember Rain." },
        { ideaId: "i4", takeaway: "Remember Rivers." },
        { ideaId: "i5", takeaway: "Remember Ice." },
      ],
    });
    const summaries = harness.runner.requestsFor("summarize");
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.context.finished).toBe(true);
    expect(summaries[0]?.prompt.split("\n")[0]).toBe("Step: summary. Grill has finished.");
    const summaryFile = readFileSync(join(harness.folders.sessionsFolder, id, "grill", "summary.md"), "utf8");
    expect(summaryFile.split("\n")[0]).toBe("# Water cycle · 🎉 Finished");
    expect(summaryFile).toContain(
      [
        "### Round 4 · Final round · 2 questions",
        "",
        "**Q1** (Grill · Evaporation, Condensation, Rain): R4 Q1?",
        "",
        "Answer: Right.",
        "",
        "Evaporation: Correct · Condensation: Correct · Rain: Correct",
      ].join("\n"),
    );
    expect((await sendCommand(harness, id, { type: "nextRound" })).status).toBe(409);
  });

  it("keeps the finishing Verdicts when the Summary fails, and Retry writes the Summary only", async () => {
    harness = await createTestApp();
    const id = await everyIdeaUnderstood(harness);
    await sendCommand(harness, id, { type: "nextRound" });
    harness.setReply("summarize", () => ({ overview: "" }));

    const failed = await answerRound(harness, id, () => "Right.");

    expect(failed.grill.stage).toBe("finished");
    expect(failed.grill.rounds[3].questions.map(({ verdicts }: { verdicts: unknown }) => verdicts)).toEqual([
      [
        { ideaId: "i1", verdict: "correct" },
        { ideaId: "i2", verdict: "correct" },
        { ideaId: "i3", verdict: "correct" },
      ],
      [
        { ideaId: "i4", verdict: "correct" },
        { ideaId: "i5", verdict: "correct" },
      ],
    ]);
    expect(failed.grill.summary).toBeUndefined();
    expect(failed.error.command).toEqual({ type: "writeSummary" });
    expect(failed.error.message).toMatch(/^Claude's summarize reply was invalid twice: /);
    const gradesBefore = harness.runner.requestsFor("grade").length;
    summaryReply(harness, "Finished at last.");

    const retried = await (await sendCommand(harness, id, failed.error.command)).json();

    expect(retried.error).toBeNull();
    expect(retried.grill.summary.overview).toBe("Finished at last.");
    expect(harness.runner.requestsFor("grade")).toHaveLength(gradesBefore);
  });

  it("says it is building the Final round while Claude works", async () => {
    harness = await createTestApp();
    const id = await everyIdeaUnderstood(harness);
    const gate = gatedReply({ questions: [1, 2].map((number) => ({ number, text: `Link ${number}?` })) });
    harness.setReply("buildRound", gate.reply);

    const building = sendCommand(harness, id, { type: "nextRound" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "nextRound" },
      message: "Building the Final round…",
    });
    gate.release();
    await building;
  });
});
