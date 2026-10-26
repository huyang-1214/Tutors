import { afterEach, describe, expect, it } from "vitest";
import type { StepRequest } from "../claude/runner";
import { createTestApp, postSession, readView, sendCommand, setGrillFormats, type TestApp } from "./testApp";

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

const quote = { text: "The sun heats the sea and water rises as vapour.", location: { file: "water.pdf", page: 1 } };

// Each written for a slot by number, every option two words long. Single: "The sun" is right. Multiple: "Sun heat" and
// "Warm air" are right.
const singleFor = (number: number) => ({
  number,
  format: "single",
  text: `Single ${number}?`,
  choices: ["Warm wind", "The sun", "The moon", "Sea salt"],
  correctIndexes: [1],
  explanation: "The sun's heat turns sea water into vapour.",
  quote,
});
const multipleFor = (number: number) => ({
  number,
  format: "multiple",
  text: `Multiple ${number}?`,
  choices: ["Sun heat", "Sea salt", "Warm air", "Cold rocks"],
  correctIndexes: [0, 2],
  explanation: "Heat from the sun and warm air both speed up evaporation.",
  quote,
});
const openFor = (number: number) => ({ number, format: "open", text: `Open ${number}?` });
const written = { single: singleFor, multiple: multipleFor, open: openFor };

type Format = keyof typeof written;

// Claude writes each slot in the first of its allowed formats, or in `pick`'s choice for it.
function writeIn(app: TestApp, pick?: (number: number, formats: Format[]) => Format): void {
  app.setReply("buildRound", (request: StepRequest<"buildRound">) => ({
    questions: request.context.slots.map(({ number, formats }) => {
      const format = pick?.(number, formats) ?? formats[0] ?? "open";
      return written[format](number);
    }),
  }));
}

async function briefed(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

describe("a Round built with choice Questions", () => {
  it("saves Single choice Questions with their options shuffled and the right option moved with them", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["single"]);
    const id = await briefed(harness);
    writeIn(harness);

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(view.error).toBeNull();
    const questions = view.grill.rounds[0].questions;
    expect(questions).toHaveLength(5);
    for (const [index, question] of questions.entries()) {
      expect(question).toMatchObject({
        id: `r1q${index + 1}`,
        text: `Single ${index + 1}?`,
        ideaIds: [`i${index + 1}`],
        level: 1,
        format: "single",
        hints: [],
        gaveUp: false,
      });
      expect([...question.choices].sort()).toEqual(["Sea salt", "The moon", "The sun", "Warm wind"]);
    }
    // Seeded per Question, so the orders differ from Claude's.
    expect(questions.some(({ choices }: { choices: string[] }) => choices[1] !== "The sun")).toBe(true);

    // "The sun" is still the right option wherever it moved, with the explanation and quote Claude wrote.
    for (const question of questions) {
      const picked = [question.choices.indexOf("The sun")];
      const answered = await (
        await sendCommand(harness, id, { type: "answer", questionId: question.id, picked })
      ).json();
      expect(answered.grill.rounds[0].questions.find(({ id: q }: { id: string }) => q === question.id)).toMatchObject({
        picked,
        correctIndexes: picked,
        verdicts: [{ ideaId: question.ideaIds[0], verdict: "correct" }],
        explanation: "The sun's heat turns sea water into vapour.",
        quote,
      });
    }

    const requests = harness.runner.requestsFor("buildRound");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.context.slots.map(({ formats }) => formats)).toEqual(Array(5).fill(["single"]));
  });

  it("saves Multiple choice Questions with every right option moved with the shuffle", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["multiple"]);
    const id = await briefed(harness);
    writeIn(harness);

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(view.error).toBeNull();
    for (const question of view.grill.rounds[0].questions) {
      expect(question.format).toBe("multiple");
      expect([...question.choices].sort()).toEqual(["Cold rocks", "Sea salt", "Sun heat", "Warm air"]);
      // Both right options picked, wherever they moved, is correct.
      const picked = ["Sun heat", "Warm air"].map((text) => question.choices.indexOf(text));
      const answered = await (
        await sendCommand(harness, id, { type: "answer", questionId: question.id, picked })
      ).json();
      const closed = answered.grill.rounds[0].questions.find(({ id: q }: { id: string }) => q === question.id);
      expect(closed.verdicts).toEqual([{ ideaId: question.ideaIds[0], verdict: "correct" }]);
      expect(closed.correctIndexes).toEqual([...picked].sort((a, b) => a - b));
      expect(closed.quote).toEqual(quote);
    }
  });

  it("mixes every ticked format in one Round, an Open answer saved as before", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["open", "single", "multiple"]);
    const id = await briefed(harness);
    const formats: Format[] = ["open", "single", "multiple", "open", "single"];
    writeIn(harness, (number) => formats[number - 1] ?? "open");

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(view.error).toBeNull();
    const questions = view.grill.rounds[0].questions;
    expect(questions.map(({ format }: { format?: string }) => format)).toEqual([
      undefined,
      "single",
      "multiple",
      undefined,
      "single",
    ]);
    expect(questions[0]).toEqual({ id: "r1q1", text: "Open 1?", ideaIds: ["i1"], level: 1, hints: [], gaveUp: false });
    const [request] = harness.runner.requestsFor("buildRound");
    expect(request?.context.slots.map(({ formats }) => formats)).toEqual(Array(5).fill(["open", "single", "multiple"]));
  });

  it("gives each slot the formats its Level allows, with the rules for writing choice Questions", async () => {
    harness = await createTestApp();
    const id = await briefed(harness);
    writeIn(harness);
    gradeByFirstWord(harness);
    // i1 right twice reaches Apply; every other idea is missed at Warm-up.
    await sendCommand(harness, id, { type: "acceptBriefing" });
    await answerRound(harness, id, (questionId) => (questionId === "r1q1" ? "Right." : "No."));
    await sendCommand(harness, id, { type: "nextRound" });
    await answerRound(harness, id, (questionId) => (questionId === "r2q5" ? "Right." : "No."));
    await setGrillFormats(harness, ["open", "single", "multiple"]);
    writeIn(harness, (_number, formats) => (formats.includes("single") ? "single" : "multiple"));

    const view = await (await sendCommand(harness, id, { type: "nextRound" })).json();

    expect(view.error).toBeNull();
    const request = harness.runner.requestsFor("buildRound").at(-1);
    expect(request?.context.slots.map(({ level, formats }) => [level, formats])).toEqual([
      [1, ["open", "single", "multiple"]],
      [1, ["open", "single", "multiple"]],
      [1, ["open", "single", "multiple"]],
      [1, ["open", "single", "multiple"]],
      [3, ["open", "multiple"]],
    ]);
    const lines = request?.prompt.split("\n") ?? [];
    expect(lines.slice(3, 5)).toEqual(["1. Warm-up, level 1", "Format: open, single or multiple, whichever fits."]);
    expect(lines).toContain("5. Apply, level 3");
    expect(lines[lines.indexOf("5. Apply, level 3") + 1]).toBe("Format: open or multiple, whichever fits.");
    expect(lines.slice(-9)).toEqual([
      "Formats: open, the learner writes the answer; single, the learner picks the one correct option; multiple, the learner picks every correct option.",
      "A single or multiple question keeps its level as options: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw.",
      "Give it 3 to 5 options, in choices. Every wrong option is a plausible mistake, one a learner who half-knows the idea would make.",
      "Every option has the same number of words and about the same number of characters, with no clue in the wording; the app shuffles the order.",
      "single has exactly one correct option; multiple has at least two correct options and at least one wrong one. correctIndexes count from 0.",
      "Give it an explanation (why the correct options are right and the others wrong) and a quote: the shortest passage from the documents that settles it, quoted exactly with its location.",
      "Use at least two different formats across the round.",
      "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      "Return the questions with their slot number, format and text, and for a single or multiple question its choices, correctIndexes, explanation and quote.",
    ]);
    expect(view.grill.rounds[2].questions.map(({ format }: { format: string }) => format)).toEqual([
      "single",
      "single",
      "single",
      "single",
      "multiple",
    ]);
  });

  it("gives a Final round's slots the formats allowed at Grill level", async () => {
    harness = await createTestApp();
    const id = await briefed(harness);
    writeIn(harness);
    gradeByFirstWord(harness);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    for (let round = 1; round <= 3; round++) {
      if (round > 1) await sendCommand(harness, id, { type: "nextRound" });
      await answerRound(harness, id, () => "Right.");
    }
    await setGrillFormats(harness, ["open", "single", "multiple"]);
    writeIn(harness, () => "multiple");

    const view = await (await sendCommand(harness, id, { type: "nextRound" })).json();

    expect(view.error).toBeNull();
    expect(view.grill.stage).toBe("final");
    const request = harness.runner.requestsFor("buildRound").at(-1);
    expect(request?.context.kind).toBe("final");
    expect(request?.context.slots.map(({ level, formats }) => [level, formats])).toEqual([
      [4, ["open", "multiple"]],
      [4, ["open", "multiple"]],
    ]);
    expect(view.grill.rounds[3].questions.map(({ format }: { format: string }) => format)).toEqual([
      "multiple",
      "multiple",
    ]);
  });

  it("uses Single choice at every Level when it is the only format ticked", async () => {
    harness = await createTestApp();
    const id = await briefed(harness);
    writeIn(harness);
    gradeByFirstWord(harness);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    for (let round = 1; round <= 3; round++) {
      if (round > 1) await sendCommand(harness, id, { type: "nextRound" });
      await answerRound(harness, id, () => "Right.");
    }
    await setGrillFormats(harness, ["single"]);

    await sendCommand(harness, id, { type: "nextRound" });

    const request = harness.runner.requestsFor("buildRound").at(-1);
    expect(request?.context.slots.map(({ formats }) => formats)).toEqual([["single"], ["single"]]);
  });
});

describe("the build-Round checks", () => {
  it("send a format the slot doesn't allow back once", async () => {
    harness = await createTestApp();
    const id = await briefed(harness);
    const replies = [
      { questions: [1, 2, 3, 4, 5].map((number) => (number === 2 ? singleFor(number) : openFor(number))) },
      { questions: [1, 2, 3, 4, 5].map(openFor) },
    ];
    harness.setReply("buildRound", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    const [first, retry] = harness.runner.requestsFor("buildRound");
    expect(retry?.prompt).toBe(
      `${first?.prompt}\n\nYour previous reply was rejected: question 2 is single, which its slot doesn't allow: write it as open.\nReply again with valid JSON for this step.`,
    );
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[1]).toEqual({
      id: "r1q2",
      text: "Open 2?",
      ideaIds: ["i2"],
      level: 1,
      hints: [],
      gaveUp: false,
    });
  });

  it("name every hard and soft problem in one fix request, then accept a soft problem left", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["single", "multiple"]);
    const id = await briefed(harness);
    const unequal = { ...singleFor(1), choices: ["Wind", "The sun", "The moon", "Salt"] };
    const replies = [
      {
        questions: [
          unequal,
          { ...multipleFor(2), correctIndexes: [2, 2] },
          { ...singleFor(3), correctIndexes: [0, 4] },
          { ...singleFor(4), quote: { ...quote, location: { file: "notes.pdf", page: 2 } } },
          { ...multipleFor(5), correctIndexes: [0, 1, 2, 3] },
        ],
      },
      { questions: [unequal, ...[2, 3, 4, 5].map(singleFor)] },
    ];
    harness.setReply("buildRound", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    const [first, retry] = harness.runner.requestsFor("buildRound");
    expect(retry?.prompt).toBe(
      `${first?.prompt}\n\nYour previous reply was rejected: ${[
        "question 2 lists a correct index twice.",
        "question 2 is multiple, so it needs at least two correct options (got 1).",
        "question 3 has a correct index past its 4 options (they count from 0).",
        "question 3 is single, so it needs exactly one correct option (got 2).",
        "question 4's quote cites notes.pdf, which isn't one of the documents (water.pdf).",
        "question 5 is multiple, so it needs at least one wrong option (all 4 are correct).",
        "question 1 has options of 1, 2, 2, 1 words: give every option the same number of words.",
      ].join(" ")}\nReply again with valid JSON for this step.`,
    );
    // The retry still breaks both soft checks: kept as it is.
    expect(view.error).toBeNull();
    expect([...view.grill.rounds[0].questions[0].choices].sort()).toEqual(["Salt", "The moon", "The sun", "Wind"]);
  });
});

describe("asked-before lines", () => {
  it("show an earlier choice Answer as the option texts picked, with its Verdict", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["single", "multiple"]);
    const id = await briefed(harness);
    writeIn(harness, (number) => (number === 2 ? "multiple" : "single"));
    await sendCommand(harness, id, { type: "acceptBriefing" });
    // Picked by text, wherever the shuffle put the options.
    const { grill } = await readView(harness, id);
    const indexesOf = (questionId: string, texts: string[]) => {
      const question = grill.rounds[0].questions.find(({ id: candidate }: { id: string }) => candidate === questionId);
      return texts.map((text) => question.choices.indexOf(text));
    };
    await sendCommand(harness, id, { type: "answer", questionId: "r1q1", picked: indexesOf("r1q1", ["The moon"]) });
    await sendCommand(harness, id, {
      type: "answer",
      questionId: "r1q2",
      picked: indexesOf("r1q2", ["Sun heat", "Warm air"]),
    });
    for (const questionId of ["r1q3", "r1q4"]) {
      await sendCommand(harness, id, { type: "answer", questionId, picked: indexesOf(questionId, ["The sun"]) });
    }
    await sendCommand(harness, id, { type: "giveUp", questionId: "r1q5" });

    await sendCommand(harness, id, { type: "nextRound" });

    const lines = harness.runner.requestsFor("buildRound").at(-1)?.prompt.split("\n") ?? [];
    expect(lines).toContain('Asked before on i1: "Single 1?". Picked: "The moon" (wrong).');
    expect(lines).toContain('Asked before on i2: "Multiple 2?". Picked: "Sun heat", "Warm air" (correct).');
    expect(lines).toContain('Asked before on i5: "Single 5?". Answer: "I don\'t know" (gave-up).');
  });
});

describe("a Hint on a choice Question", () => {
  it("gives Claude the options and says never to name or rule one out", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["single"]);
    const id = await briefed(harness);
    writeIn(harness);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    const options: string[] = (await readView(harness, id)).grill.rounds[0].questions[0].choices;

    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });

    const [request] = harness.runner.requestsFor("hint");
    expect(request?.prompt).toBe(
      [
        "Step: hint 1 of 3.",
        "Question (Warm-up, level 1): Single 1?",
        "It is a single choice question (one option is right). Its options:",
        ...options.map((option) => `- ${option}`),
        "Write hint 1: a nudge towards the answer, more detailed than any earlier hint, that still leaves the learner to work out the answer. Point at the idea, never at a page or slide.",
        "Never name an option or rule one out: the learner still has to pick for themselves.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
  });
});

describe("fake Claude", () => {
  it("builds a Round in the ticked formats that passes the checks the first time", async () => {
    harness = await createTestApp();
    await setGrillFormats(harness, ["open", "single", "multiple"]);
    const id = await briefed(harness);

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(view.error).toBeNull();
    expect(harness.runner.requestsFor("buildRound")).toHaveLength(1);
    const questions = view.grill.rounds[0].questions;
    expect(questions.map(({ format }: { format?: string }) => format)).toEqual([
      undefined,
      "single",
      "multiple",
      undefined,
      undefined,
    ]);
    // Its quote, shown once answered, cites its fake Document.
    const answered = await (await sendCommand(harness, id, { type: "giveUp", questionId: "r1q2" })).json();
    expect(answered.grill.rounds[0].questions[1].quote.location).toEqual({ file: "water.pdf", page: 2 });
  });
});

// Claude grades a written Answer starting "Right" correct and any other wrong.
function gradeByFirstWord(app: TestApp): void {
  app.setReply("grade", (request) => {
    const verdict = request.context.answer.startsWith("Right") ? "correct" : "wrong";
    return {
      verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict })),
      feedback: `Graded ${verdict}.`,
      ...(verdict === "correct" ? {} : { quote }),
    };
  });
}

// Writes an Answer to every Question of the latest Round.
async function answerRound(app: TestApp, id: string, answers: (questionId: string) => string): Promise<void> {
  const { grill } = await readView(app, id);
  for (const { id: questionId } of grill.rounds.at(-1).questions) {
    await sendCommand(app, id, { type: "answer", questionId, answer: answers(questionId) });
  }
}
