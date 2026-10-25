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

// A Session at Round 1: five Warm-up Questions, r1q1 to r1q5, one per Key idea i1 to i5.
async function inRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
  }));
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

// Hint k says which one it is, so a test can tell them apart.
const numberedHints = (app: TestApp) =>
  app.setReply("hint", (request) => ({ hint: `Nudge ${request.context.hintNumber}.` }));

const explanationReply = {
  explanation: "The sun warms the sea, and the warmed water rises into the air as vapour.",
  quote: { text: "The sun heats the sea and water rises as vapour.", location: { file: "docs/water.pdf", page: 1 } },
};

describe("saying I don't know", () => {
  // Round 1 is all Warm-up, so the Level stays at its minimum; the rules test covers the drop from each Level.
  it("closes the Question with Claude's explanation and quote, counted as wrong: the idea is missed", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    harness.setReply("explain", () => ({
      ...explanationReply,
      newGlossaryTerms: [{ term: "Evaporate", definition: "Turn from liquid into gas." }],
    }));

    const response = await sendCommand(harness, id, { type: "giveUp", questionId: "r1q1" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[0]).toEqual({
      id: "r1q1",
      text: "Question 1?",
      ideaIds: ["i1"],
      level: 1,
      hints: [expect.any(String)],
      gaveUp: true,
      verdicts: [{ ideaId: "i1", verdict: "gave-up" }],
      feedback: "The sun warms the sea, and the warmed water rises into the air as vapour.",
      quote: { text: "The sun heats the sea and water rises as vapour.", location: { file: "water.pdf", page: 1 } },
    });
    expect(view.grill.ideaProgress.slice(0, 2)).toEqual([
      { ideaId: "i1", status: "missed", level: 1 },
      { ideaId: "i2", status: "unseen", level: 1 },
    ]);
    expect(view.session.glossary.map(({ term }: { term: string }) => term)).toEqual(["Vapour", "Evaporate"]);
    expect(harness.runner.requestsFor("grade")).toHaveLength(0);

    const [request] = harness.runner.requestsFor("explain");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      questionId: "r1q1",
      question: "Question 1?",
      ideas: [{ id: "i1", title: "Evaporation", sources: [{ file: "water.pdf", page: 1 }] }],
    });
    expect(request?.prompt).toBe(
      [
        "Step: explanation.",
        'The learner said "I don\'t know" to: Question 1?',
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "Explain the answer simply and kindly, plus the shortest passage from the documents that settles it, quoted exactly with its location.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
  });

  it("says it is explaining while Claude works", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const gate = gatedReply(explanationReply);
    harness.setReply("explain", gate.reply);

    const givingUp = sendCommand(harness, id, { type: "giveUp", questionId: "r1q2" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "giveUp", questionId: "r1q2" },
      message: "Explaining…",
    });
    gate.release();
    expect((await (await givingUp).json()).busy).toBeNull();
  });

  it("is refused on a closed Question with a rule error, before any Claude call", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("explain", () => explanationReply);
    await sendCommand(harness, id, { type: "giveUp", questionId: "r1q1" });
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "giveUp", questionId: "r1q1" });

    expect(response.status).toBe(409);
    expect(harness.runner.requestsFor("explain")).toHaveLength(1);
    expect(await readView(harness, id)).toEqual(before);
  });
});

describe("an Answer given after a Hint", () => {
  it("is graded on itself, with the Hints in the prompt, and a correct Verdict counts as partial", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    numberedHints(harness);
    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    harness.setReply("grade", () => ({ verdicts: [{ ideaId: "i1", verdict: "correct" }], feedback: "Right." }));

    const view = await (
      await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." })
    ).json();

    const [request] = harness.runner.requestsFor("grade");
    expect(request?.context.hints).toEqual(["Nudge 1.", "Nudge 2."]);
    expect(request?.prompt).toBe(
      [
        "Step: grading.",
        "Question (Warm-up, level 1): Question 1?",
        "It tests:",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "Hint 1 you gave before this answer: Nudge 1.",
        "Hint 2 you gave before this answer: Nudge 2.",
        "The learner's answer: The sun heats the sea.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Grade the answer itself; the app already counts an answer given after a hint as partial.",
        "Return a verdict for each tested idea, feedback, and a quote with its location when the answer is short of correct.",
      ].join("\n"),
    );
    // Claude's Verdict is kept as given; the idea moves as for a partial one: same Level, partial.
    expect(view.grill.rounds[0].questions[0]).toMatchObject({
      hints: ["Nudge 1.", "Nudge 2."],
      answer: "The sun heats the sea.",
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
    });
    expect(view.grill.ideaProgress[0]).toEqual({ ideaId: "i1", status: "partial", level: 1 });
  });
});

describe("asking for a Hint", () => {
  it("adds Claude's Hint to the open Question, leaving Levels and Statuses as they were", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("hint", () => ({
      hint: "Think about what the sun does to the sea.",
      newGlossaryTerms: [{ term: "Heat", definition: "Energy that warms things." }],
    }));
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[0]).toEqual({
      id: "r1q1",
      text: "Question 1?",
      ideaIds: ["i1"],
      level: 1,
      hints: ["Think about what the sun does to the sea."],
      gaveUp: false,
    });
    expect(view.grill.ideaProgress).toEqual(before.grill.ideaProgress);
    expect(view.session.glossary.map(({ term }: { term: string }) => term)).toEqual(["Vapour", "Heat"]);

    const [request] = harness.runner.requestsFor("hint");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.prompt).toBe(
      [
        "Step: hint 1 of 3.",
        "Question (Warm-up, level 1): Question 1?",
        "Write hint 1: a nudge towards the answer, more detailed than any earlier hint, that still leaves the learner to work out the answer. Point at the idea, never at a page or slide.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
  });

  it("gives each later Hint the earlier ones, to be more detailed than them", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    numberedHints(harness);

    for (let k = 0; k < 3; k++) await sendCommand(harness, id, { type: "hint", questionId: "r1q2" });

    const view = await readView(harness, id);
    expect(view.grill.rounds[0].questions[1].hints).toEqual(["Nudge 1.", "Nudge 2.", "Nudge 3."]);
    const third = harness.runner.requestsFor("hint")[2];
    expect(third?.context).toEqual({
      questionId: "r1q2",
      question: "Question 2?",
      hintNumber: 3,
      hints: ["Nudge 1.", "Nudge 2."],
    });
    expect(third?.prompt).toBe(
      [
        "Step: hint 3 of 3.",
        "Question (Warm-up, level 1): Question 2?",
        "Hint 1 already given: Nudge 1.",
        "Hint 2 already given: Nudge 2.",
        "Write hint 3: a nudge towards the answer, more detailed than any earlier hint, that still leaves the learner to work out the answer. Point at the idea, never at a page or slide.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
  });

  it("refuses a fourth Hint with a rule error, before any Claude call", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    numberedHints(harness);
    for (let k = 0; k < 3; k++) await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "No hints left: answer, or say you don't know." });
    expect(harness.runner.requestsFor("hint")).toHaveLength(3);
    expect(await readView(harness, id)).toEqual(before);
  });

  it("says it is thinking of a hint while Claude works", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const gate = gatedReply({ hint: "A nudge." });
    harness.setReply("hint", gate.reply);

    const hinting = sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "hint", questionId: "r1q1" },
      message: "Thinking of a hint…",
    });
    gate.release();
    expect((await (await hinting).json()).busy).toBeNull();
  });
});
