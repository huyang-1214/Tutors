import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sessionViewSchema } from "../../shared/schemas";
import {
  createTestApp,
  makeChoiceQuestion,
  postSession,
  readView,
  sendCommand,
  type ChoiceParts,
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

// A Session at Round 1: five Warm-up Questions, r1q1 to r1q5, one per Key idea i1 to i5, with Claude grading a
// written Answer starting "Right" correct and any other wrong.
async function inRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `R${request.context.round} Q${number}?` })),
  }));
  app.setReply("grade", (request) => {
    const verdict = request.context.answer.startsWith("Right") ? "correct" : "wrong";
    return {
      verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict })),
      feedback: `Graded ${verdict}.`,
      ...(verdict === "correct" ? {} : { quote }),
    };
  });
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

const quote = { text: "The sun heats the sea and water rises as vapour.", location: { file: "water.pdf", page: 1 } };

// Single choice: B is right. Multiple choice: A and C are right.
const single: ChoiceParts = {
  format: "single",
  choices: ["Wind", "The sun", "The moon", "Salt"],
  correctIndexes: [1],
  explanation: "The sun's heat turns sea water into vapour.",
  quote,
};
const multiple: ChoiceParts = {
  format: "multiple",
  choices: ["Heat from the sun", "Salt in the sea", "Warm air", "Cold rocks", "Moonlight"],
  correctIndexes: [0, 2],
  explanation: "Heat from the sun and warm air both speed up evaporation.",
  quote,
};

const pick = (questionId: string, picked: number[]) => ({ type: "answer", questionId, picked });

describe("the Session view of a choice Question", () => {
  it("leaves out the right options, the explanation and the quote until it is answered or given up", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);
    await makeChoiceQuestion(harness, id, "r1q2", multiple);
    await makeChoiceQuestion(harness, id, "r1q3", single);
    await sendCommand(harness, id, pick("r1q2", [0]));
    await sendCommand(harness, id, { type: "giveUp", questionId: "r1q3" });

    const view = await readView(harness, id);

    expect(sessionViewSchema.safeParse(view).success).toBe(true);
    expect(view.grill.rounds[0].questions[0]).toEqual({
      id: "r1q1",
      text: "R1 Q1?",
      ideaIds: ["i1"],
      level: 1,
      hints: [],
      gaveUp: false,
      format: "single",
      choices: ["Wind", "The sun", "The moon", "Salt"],
    });
    expect(view.grill.rounds[0].questions[1]).toMatchObject({
      correctIndexes: [0, 2],
      explanation: multiple.explanation,
      quote,
    });
    expect(view.grill.rounds[0].questions[2]).toMatchObject({
      correctIndexes: [1],
      explanation: single.explanation,
      quote,
    });
  });

  it("still checks the picks against the right options it left out", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);

    const view = await (await sendCommand(harness, id, pick("r1q1", [1]))).json();

    expect(sessionViewSchema.safeParse(view).success).toBe(true);
    expect(view.grill.rounds[0].questions[0].verdicts).toEqual([{ ideaId: "i1", verdict: "correct" }]);
  });
});

describe("answering a choice Question", () => {
  it("checks the picks at once with no Claude call, closing it with the explanation as feedback and its quote", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);
    const asked = harness.runner.requests.length;

    const response = await sendCommand(harness, id, pick("r1q1", [1]));

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.busy).toBeNull();
    expect(view.grill.rounds[0].questions[0]).toEqual({
      id: "r1q1",
      text: "R1 Q1?",
      ideaIds: ["i1"],
      level: 1,
      hints: [],
      gaveUp: false,
      ...single,
      picked: [1],
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
      feedback: "The sun's heat turns sea water into vapour.",
    });
    expect(harness.runner.requests).toHaveLength(asked);
    expect(await readView(harness, id)).toEqual(view);
  });

  // Round 1 is all Warm-up; the rules test covers every Level.
  it.each<[string, string, ChoiceParts, number[], { status: string; level: number }]>([
    ["the right Single choice", "correct", single, [1], { status: "partial", level: 2 }],
    ["a wrong Single choice", "wrong", single, [3], { status: "missed", level: 1 }],
    ["every right option of a Multiple choice", "correct", multiple, [2, 0], { status: "partial", level: 2 }],
    ["some right options and nothing wrong", "partial", multiple, [2], { status: "partial", level: 1 }],
    ["a wrong pick among right ones", "wrong", multiple, [0, 1, 2], { status: "missed", level: 1 }],
  ])("scores %s %s and moves the idea's Status and Level", async (_case, verdict, parts, picked, standing) => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", parts);

    const view = await (await sendCommand(harness, id, pick("r1q1", picked))).json();

    expect(view.grill.rounds[0].questions[0].verdicts).toEqual([{ ideaId: "i1", verdict }]);
    expect(view.grill.ideaProgress[0]).toEqual({ ideaId: "i1", ...standing });
  });

  it("marks an idea understood from a whole Multiple choice at Apply", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", multiple);
    await harness.changeRecords(id, (records) => ({
      ...records,
      grill: records.grill && {
        ...records.grill,
        ideaProgress: records.grill.ideaProgress.map((standing, index) =>
          index === 0 ? { ...standing, status: "partial", level: 3 } : standing,
        ),
        rounds: records.grill.rounds.map((round) => ({
          ...round,
          questions: round.questions.map((question) => (question.id === "r1q1" ? { ...question, level: 3 } : question)),
        })),
      },
    }));

    const view = await (await sendCommand(harness, id, pick("r1q1", [0, 2]))).json();

    expect(view.grill.ideaProgress[0]).toEqual({ ideaId: "i1", status: "understood", level: 4 });
  });

  it("counts a right Answer after a Hint as partial, the Hint coming from the usual step", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);
    harness.setReply("hint", () => ({ hint: "Think of what is hot." }));
    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });

    const view = await (await sendCommand(harness, id, pick("r1q1", [1]))).json();

    expect(harness.runner.requestsFor("hint")).toHaveLength(1);
    expect(view.grill.rounds[0].questions[0]).toMatchObject({
      hints: ["Think of what is hot."],
      picked: [1],
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
    });
    expect(view.grill.ideaProgress[0]).toEqual({ ideaId: "i1", status: "partial", level: 1 });
  });

  it.each<[string, string, unknown]>([
    ["two picks on a Single choice", "r1q1", { picked: [0, 1] }],
    ["no pick on a Single choice", "r1q1", { picked: [] }],
    ["no pick on a Multiple choice", "r1q2", { picked: [] }],
    ["a pick past the last option", "r1q2", { picked: [0, 5] }],
    ["the same option picked twice on a Single choice", "r1q1", { picked: [1, 1] }],
    ["the same option picked twice on a Multiple choice", "r1q2", { picked: [0, 2, 2] }],
    ["a written Answer to a choice Question", "r1q1", { answer: "The sun." }],
    ["a written Answer and picks together", "r1q1", { answer: "The sun.", picked: [1] }],
    ["picks on an Open answer Question", "r1q3", { picked: [0] }],
    ["picks on a choice Question already answered", "r1q4", { picked: [1] }],
  ])("refuses %s with a rule error, changing nothing", async (_case, questionId, answer) => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);
    await makeChoiceQuestion(harness, id, "r1q2", multiple);
    await makeChoiceQuestion(harness, id, "r1q4", single);
    await sendCommand(harness, id, pick("r1q4", [3]));
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "answer", questionId, ...(answer as object) });

    expect(response.status).toBe(409);
    expect(harness.runner.requestsFor("grade")).toHaveLength(0);
    expect(await readView(harness, id)).toEqual(before);
  });

  it("still grades a written Answer to an Open answer Question in the same Round", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);

    const view = await (
      await sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Right." })
    ).json();

    expect(harness.runner.requestsFor("grade")).toHaveLength(1);
    expect(view.grill.rounds[0].questions[1]).toMatchObject({ answer: "Right.", feedback: "Graded correct." });
    expect(view.grill.rounds[0].questions[1]).not.toHaveProperty("format");
  });
});

describe("saying I don't know to a choice Question", () => {
  it("closes it with no Claude call, every idea gave-up and the explanation as feedback", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", multiple);
    const asked = harness.runner.requests.length;

    const view = await (await sendCommand(harness, id, { type: "giveUp", questionId: "r1q1" })).json();

    expect(view.error).toBeNull();
    expect(harness.runner.requests).toHaveLength(asked);
    expect(view.grill.rounds[0].questions[0]).toEqual({
      id: "r1q1",
      text: "R1 Q1?",
      ideaIds: ["i1"],
      level: 1,
      hints: [],
      ...multiple,
      gaveUp: true,
      verdicts: [{ ideaId: "i1", verdict: "gave-up" }],
      feedback: "Heat from the sun and warm air both speed up evaporation.",
    });
    expect(view.grill.ideaProgress[0]).toEqual({ ideaId: "i1", status: "missed", level: 1 });
  });
});

describe("saying a choice Question's explanation again, simpler", () => {
  it("restates the explanation once the Question is answered", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", single);
    await sendCommand(harness, id, pick("r1q1", [0]));
    harness.setReply("simplify", () => ({ simpler: "The sun warms the sea." }));

    const view = await (
      await sendCommand(harness, id, { type: "simplify", target: { kind: "feedback", questionId: "r1q1" } })
    ).json();

    expect(view.grill.rounds[0].questions[0].simplerFeedback).toBe("The sun warms the sea.");
    expect(harness.runner.requestsFor("simplify")[0]?.prompt).toBe(
      '/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n' +
        "The sun's heat turns sea water into vapour.",
    );
  });
});

// Answers every Question of the latest Round: a written "Right." for an Open answer, the right options of a choice.
async function answerRoundRight(app: TestApp, id: string): Promise<void> {
  const view = await readView(app, id);
  for (const { id: questionId } of view.grill.rounds.at(-1).questions) {
    await sendCommand(app, id, { type: "answer", questionId, answer: "Right." });
  }
}

// Three Rounds answered right take every idea to understood at Grill level; then the Final round is built, its
// Questions r4q1 (i1 to i3) and r4q2 (i4 and i5) made Multiple choice.
async function inFinalRoundOfChoices(app: TestApp): Promise<string> {
  const id = await inRoundOne(app);
  for (let round = 1; round <= 3; round++) {
    await answerRoundRight(app, id);
    await sendCommand(app, id, { type: "nextRound" });
  }
  await makeChoiceQuestion(app, id, "r4q1", multiple);
  await makeChoiceQuestion(app, id, "r4q2", multiple);
  return id;
}

describe("a Final round of choice Questions", () => {
  it("gives every idea of a Question its Verdict: a partial one fails them all back to Apply", async () => {
    harness = await createTestApp();
    const id = await inFinalRoundOfChoices(harness);
    expect((await readView(harness, id)).grill.stage).toBe("final");

    await sendCommand(harness, id, pick("r4q1", [0, 2]));
    const view = await (await sendCommand(harness, id, pick("r4q2", [0]))).json();

    expect(view.grill.rounds[3].questions[1].verdicts).toEqual([
      { ideaId: "i4", verdict: "partial" },
      { ideaId: "i5", verdict: "partial" },
    ]);
    expect(view.grill.stage).toBe("active");
    expect(view.grill.ideaProgress).toEqual([
      { ideaId: "i1", status: "understood", level: 4 },
      { ideaId: "i2", status: "understood", level: 4 },
      { ideaId: "i3", status: "understood", level: 4 },
      { ideaId: "i4", status: "partial", level: 3 },
      { ideaId: "i5", status: "partial", level: 3 },
    ]);
  });

  it("passed finishes Grill and writes the Summary, as a graded Final round does", async () => {
    harness = await createTestApp();
    const id = await inFinalRoundOfChoices(harness);
    harness.setReply("summarize", (request) => ({
      overview: "Well done.",
      takeaways: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, takeaway: "Remember it." })),
    }));

    await sendCommand(harness, id, pick("r4q1", [0, 2]));
    const view = await (await sendCommand(harness, id, pick("r4q2", [2, 0]))).json();

    expect(view.error).toBeNull();
    expect(view.grill.stage).toBe("finished");
    expect(view.grill.summary.overview).toBe("Well done.");
    expect(harness.runner.requestsFor("summarize")).toHaveLength(1);
  });
});

describe("the Summary of choice Questions", () => {
  it("shows the options picked as the Answer, and the right options under a mistake", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    await makeChoiceQuestion(harness, id, "r1q1", multiple);
    await makeChoiceQuestion(harness, id, "r1q2", single);
    await sendCommand(harness, id, pick("r1q1", [0, 1]));
    await sendCommand(harness, id, pick("r1q2", [1]));
    await sendCommand(harness, id, { type: "answer", questionId: "r1q3", answer: "Snow." });
    harness.setReply("summarize", (request) => ({
      overview: "Revisit evaporation.",
      takeaways: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, takeaway: "Remember it." })),
    }));

    await sendCommand(harness, id, { type: "writeSummary" });

    const summaryFile = readFileSync(join(harness.folders.sessionsFolder, id, "grill", "summary.md"), "utf8");
    expect(summaryFile).toContain(
      [
        "## Mistakes and corrections",
        "",
        "### Round 1, Q1 · Evaporation",
        "",
        "**Question:** R1 Q1?",
        "",
        "**Your answer:** Heat from the sun; Salt in the sea",
        "",
        "**Right answer:** Heat from the sun; Warm air",
        "",
        "**Correction:** Heat from the sun and warm air both speed up evaporation.",
        "",
        "> The sun heats the sea and water rises as vapour.",
        "",
        "_Source_: water.pdf, page 1",
        "",
        "### Round 1, Q3 · Rain",
        "",
        "**Question:** R1 Q3?",
        "",
        "**Your answer:** Snow.",
        "",
        "**Correction:** Graded wrong.",
      ].join("\n"),
    );
    expect(summaryFile).toContain(
      [
        "### Round 1 · 5 questions",
        "",
        "**Q1** (Warm-up · Evaporation): R1 Q1?",
        "",
        "Answer: Heat from the sun; Salt in the sea",
        "",
        "Not quite",
        "",
        "**Q2** (Warm-up · Condensation): R1 Q2?",
        "",
        "Answer: The sun",
        "",
        "Correct",
      ].join("\n"),
    );
  });
});

describe("a Round saved before choice Questions", () => {
  it("loads as it was, its Questions Open answers that still take a written Answer", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");
    const answered = {
      id: "r1q1",
      text: "What does the sun do to the sea?",
      ideaIds: ["i1"],
      level: 1,
      answer: "It heats it.",
      hints: ["Think of heat."],
      gaveUp: false,
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
      feedback: "Yes.",
    };
    const open = { id: "r1q2", text: "What do clouds form from?", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false };
    const grillFolder = join(harness.folders.sessionsFolder, "Water cycle", "grill");
    mkdirSync(grillFolder, { recursive: true });
    writeFileSync(
      join(grillFolder, "grill.json"),
      JSON.stringify({
        stage: "active",
        sdkSessionId: "old-conversation",
        ideaProgress: [
          { ideaId: "i1", status: "partial", level: 2 },
          { ideaId: "i2", status: "unseen", level: 1 },
        ],
        rounds: [{ number: 1, kind: "normal", writtenIn: "en", questions: [answered, open] }],
        sideQuestions: [],
      }),
    );
    harness.restart();

    const view = await readView(harness, "Water cycle");

    expect(view.grill.rounds[0].questions).toEqual([answered, open]);
    harness.setReply("grade", () => ({ verdicts: [{ ideaId: "i2", verdict: "correct" }], feedback: "Right." }));
    const graded = await (
      await sendCommand(harness, "Water cycle", { type: "answer", questionId: "r1q2", answer: "Vapour." })
    ).json();
    expect(graded.grill.rounds[0].questions[1]).toMatchObject({
      answer: "Vapour.",
      verdicts: [{ verdict: "correct" }],
    });
  });
});
