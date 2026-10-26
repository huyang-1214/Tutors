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

// A Session at Round 1: five Warm-up Questions, r1q1 to r1q5, one per Key idea i1 to i5. Each Round's Questions say
// which Round and slot they are.
async function inRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `R${request.context.round} Q${number}?` })),
  }));
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

const quote = { text: "The sun heats the sea and water rises as vapour.", location: { file: "water.pdf", page: 1 } };

// A Key idea's source: a page of water.pdf.
const page = (number: number) => ({ file: "water.pdf", page: number });

// Claude grades by the Answer's first word: "Right", "Half" or anything else for wrong.
function gradeByFirstWord(app: TestApp): void {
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
  app.setReply("explain", () => ({ explanation: "Here is the answer.", quote }));
  app.setReply("hint", () => ({ hint: "A nudge." }));
}

// Round 1 with every kind of close: i1 correct, i2 partial, i3 wrong, i4 given up, i5 correct after a Hint.
async function playRoundOne(app: TestApp, id: string): Promise<void> {
  gradeByFirstWord(app);
  await sendCommand(app, id, { type: "answer", questionId: "r1q1", answer: "Right: the sun heats the sea." });
  await sendCommand(app, id, { type: "answer", questionId: "r1q2", answer: "Half: it gets\ncold." });
  await sendCommand(app, id, { type: "answer", questionId: "r1q3", answer: 'Snow "falls".' });
  await sendCommand(app, id, { type: "giveUp", questionId: "r1q4" });
  await sendCommand(app, id, { type: "hint", questionId: "r1q5" });
  await sendCommand(app, id, { type: "answer", questionId: "r1q5", answer: "Right: glaciers." });
}

describe("the next Round", () => {
  it("asks missed ideas first, then partial, at each idea's Level, following up on what was asked before", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await playRoundOne(harness, id);

    const response = await sendCommand(harness, id, { type: "nextRound" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.stage).toBe("active");
    expect(view.grill.rounds).toHaveLength(2);
    expect(view.grill.rounds[1]).toEqual({
      number: 2,
      kind: "normal",
      questions: [
        { id: "r2q1", text: "R2 Q1?", ideaIds: ["i3"], level: 1, hints: [], gaveUp: false },
        { id: "r2q2", text: "R2 Q2?", ideaIds: ["i4"], level: 1, hints: [], gaveUp: false },
        { id: "r2q3", text: "R2 Q3?", ideaIds: ["i1"], level: 2, hints: [], gaveUp: false },
        { id: "r2q4", text: "R2 Q4?", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false },
        { id: "r2q5", text: "R2 Q5?", ideaIds: ["i5"], level: 1, hints: [], gaveUp: false },
      ],
    });

    const [, request] = harness.runner.requestsFor("buildRound");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      round: 2,
      kind: "normal",
      slots: [
        { number: 1, level: 1, formats: ["open"], ideas: [{ id: "i3", title: "Rain", sources: [page(3)] }] },
        { number: 2, level: 1, formats: ["open"], ideas: [{ id: "i4", title: "Rivers", sources: [page(4)] }] },
        { number: 3, level: 2, formats: ["open"], ideas: [{ id: "i1", title: "Evaporation", sources: [page(1)] }] },
        { number: 4, level: 1, formats: ["open"], ideas: [{ id: "i2", title: "Condensation", sources: [page(2)] }] },
        { number: 5, level: 1, formats: ["open"], ideas: [{ id: "i5", title: "Ice", sources: [page(5)] }] },
      ],
    });
    expect(request?.prompt).toBe(
      [
        "Step: round 2.",
        "Write exactly one question per numbered slot, at its level.",
        "Where an idea was asked before (listed under it), come at it from a new angle: a different question, never the earlier one reworded.",
        "1. Warm-up, level 1",
        "Format: open.",
        "- i3: Rain. Clouds drop water as rain.",
        'Asked before on i3: "R1 Q3?". Answer: "Snow "falls"." (wrong).',
        "2. Warm-up, level 1",
        "Format: open.",
        "- i4: Rivers. Rain runs back to the sea.",
        'Asked before on i4: "R1 Q4?". Answer: "I don\'t know" (gave-up).',
        "3. Explain, level 2",
        "Format: open.",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        'Asked before on i1: "R1 Q1?". Answer: "Right: the sun heats the sea." (correct).',
        "4. Warm-up, level 1",
        "Format: open.",
        "- i2: Condensation. Vapour cools into clouds.",
        'Asked before on i2: "R1 Q2?". Answer: "Half: it gets cold." (partial).',
        "5. Warm-up, level 1",
        "Format: open.",
        "- i5: Ice. Some water is stored as ice.",
        'Asked before on i5: "R1 Q5?". Answer: "Right: glaciers." (partial).',
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Return the questions with their slot number and text.",
      ].join("\n"),
    );
  });

  // Leaving understood ideas out is covered by the rules test: no idea can reach Apply in two Rounds from Warm-up.
  it("lists every earlier Question on an idea, oldest first", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await playRoundOne(harness, id);
    await sendCommand(harness, id, { type: "nextRound" });
    // Round 2: i3 and i4 right at Warm-up, i1 right at Explain, i2 and i5 wrong.
    for (const [questionId, answer] of [
      ["r2q1", "Right: rain falls."],
      ["r2q2", "Right: rivers flow."],
      ["r2q3", "Right: vapour rises."],
      ["r2q4", "Clouds are smoke."],
      ["r2q5", "Ice is rock."],
    ]) {
      await sendCommand(harness, id, { type: "answer", questionId, answer });
    }

    const view = await (await sendCommand(harness, id, { type: "nextRound" })).json();

    expect(view.grill.rounds[2].questions).toEqual([
      { id: "r3q1", text: "R3 Q1?", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false },
      { id: "r3q2", text: "R3 Q2?", ideaIds: ["i5"], level: 1, hints: [], gaveUp: false },
      { id: "r3q3", text: "R3 Q3?", ideaIds: ["i1"], level: 3, hints: [], gaveUp: false },
      { id: "r3q4", text: "R3 Q4?", ideaIds: ["i3"], level: 2, hints: [], gaveUp: false },
      { id: "r3q5", text: "R3 Q5?", ideaIds: ["i4"], level: 2, hints: [], gaveUp: false },
    ]);
    const [, , request] = harness.runner.requestsFor("buildRound");
    expect(request?.prompt).toContain(
      [
        "1. Warm-up, level 1",
        "Format: open.",
        "- i2: Condensation. Vapour cools into clouds.",
        'Asked before on i2: "R1 Q2?". Answer: "Half: it gets cold." (partial).',
        'Asked before on i2: "R2 Q4?". Answer: "Clouds are smoke." (wrong).',
        "2. Warm-up, level 1",
      ].join("\n"),
    );
  });

  it("says it is building the next round while Claude works", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await playRoundOne(harness, id);
    const gate = gatedReply({
      questions: [1, 2, 3, 4, 5].map((number) => ({ number, text: `Next ${number}?` })),
    });
    harness.setReply("buildRound", gate.reply);

    const building = sendCommand(harness, id, { type: "nextRound" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "nextRound" },
      message: "Building the next round…",
    });
    gate.release();
    expect((await (await building).json()).busy).toBeNull();
  });

  it.each([
    ["while a Question of the Round is still open", "Answer every question in this round first.", true],
    ["before Grill has gone past its Briefing", "Start Grill from the Briefing first.", false],
  ])("is refused %s with a rule error, before any Claude call", async (_case, error, accepted) => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");
    if (accepted) await sendCommand(harness, "Water cycle", { type: "acceptBriefing" });
    const before = await readView(harness, "Water cycle");
    const buildsBefore = harness.runner.requestsFor("buildRound").length;

    const response = await sendCommand(harness, "Water cycle", { type: "nextRound" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(harness.runner.requestsFor("buildRound")).toHaveLength(buildsBefore);
    expect(await readView(harness, "Water cycle")).toEqual(before);
  });
});
