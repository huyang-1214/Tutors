import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ChoiceParts } from "../../shared/schemas";
import { fakeClaudeScript } from "../claude/fakeClaudeScript";
import type { StepRequest } from "../claude/runner";
import {
  createTestApp,
  makeChoiceQuestion,
  postSession,
  readView,
  sendCommand,
  setLanguage,
  type TestApp,
  whenAborted,
} from "./testApp";
import { folderFile, id, lessonReply, quote, savedRecord, send, studiedInEnglish } from "./translationTestSupport";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

// A Session studied in English with every kind of piece: the Briefing, Learn's Lesson 1 (a Quiz answer given) and a
// Side question, Grill's Round 1 (r1q1 answered, with a quote) and a Side question, the Summary, and a Note.
async function studiedEveryPiece(app: TestApp): Promise<void> {
  await studiedInEnglish(app);
  await send(app, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });
  await send(app, { type: "sideQuestion", question: "What is rain?" });
  await send(app, { type: "writeSummary" });
  await send(app, { type: "answerQuiz", lessonNumber: 1, questionIndex: 0, chosenIndexes: [1] });
  await send(app, { type: "learnSideQuestion", question: "Why salt?" });
  await send(app, { type: "addNote", text: "Keep it short." });
}

// The piece each translate call was for, in order.
function translatedPieces(app: TestApp): unknown[] {
  return app.runner.requestsFor("translate").map(({ context }) => context.piece);
}

const everyPiece = [
  { kind: "briefing" },
  { kind: "lesson", lessonNumber: 1 },
  { kind: "sideQuestions", mode: "learn" },
  { kind: "round", roundNumber: 1 },
  { kind: "sideQuestions", mode: "grill" },
  { kind: "summary" },
];

describe("translateSession", () => {
  it("translates every piece in order, the Briefing first, saving each as it passes, with progress", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    const app = harness;
    // What the page shows as each piece is sent: the busy message, and whether the piece before it is saved.
    const seen: { busy: string | undefined; progress: unknown; briefing: string; lessonTitle: string }[] = [];
    app.setReply("translate", async (request: StepRequest<"translate">) => {
      const view = await readView(app, id);
      seen.push({
        busy: view.busy?.message,
        progress: view.busy?.progress,
        briefing: view.session.briefing.summary,
        lessonTitle: view.learn.lessons[0].content.title,
      });
      return fakeClaudeScript(request);
    });

    const response = await sendCommand(harness, id, { type: "translateSession" });

    expect(response.status).toBe(200);
    expect(translatedPieces(harness)).toEqual(everyPiece);
    expect(seen.map(({ busy }) => busy)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `正在翻译第 ${n} 项，共 6 项…`));
    // For the progress bar: the pieces done before the one being translated, out of all of them.
    expect(seen.map(({ progress }) => progress)).toEqual([0, 1, 2, 3, 4, 5].map((done) => ({ done, total: 6 })));
    expect(seen[0]?.briefing).toBe("Water moves between sea, sky and land.");
    expect(seen[1]?.briefing).toBe("[中文] Water moves between sea, sky and land.");
    expect(seen[1]?.lessonTitle).toBe("Why water rises");
    expect(seen[2]?.lessonTitle).toBe("[中文] Why water rises");
    // The Briefing's translated glossary is given to every later piece.
    const [, lessonRequest] = harness.runner.requestsFor("translate");
    expect(lessonRequest?.prompt).toContain("Glossary so far, translated: Vapour → [中文] Vapour.");

    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.busy).toBeNull();
    expect(view.translation).toBeNull();
    expect(view.session.ideas[0].title).toBe("[中文] Evaporation");
    expect(view.session.glossary[0]).toMatchObject({ term: "[中文] Vapour", definition: "[中文] Water as a gas." });
    const [lesson] = view.learn.lessons;
    expect(lesson.content.title).toBe("[中文] Why water rises");
    expect(lesson.quiz[0]).toMatchObject({ question: "[中文] Question 1?", correctIndexes: [0], chosenIndexes: [1] });
    expect(view.learn.sideQuestions[0].question).toBe("Why salt?");
    expect(view.learn.sideQuestions[0].answer).toMatch(/^\[中文\] /);
    const [question] = view.grill.rounds[0].questions;
    expect(question).toMatchObject({
      text: "[中文] Question 1 of round 1?",
      answer: "The sun heats the sea.",
      feedback: "[中文] Half right.",
      quote,
    });
    expect(view.grill.sideQuestions[0].question).toBe("What is rain?");
    expect(view.grill.sideQuestions[0].answer).toMatch(/^\[中文\] /);
    expect(view.grill.summary.overview).toBe("[中文] You know the sun's part.");
    expect(view.session.directions).toBe("For a geography exam.");
    expect(view.session.notes[0].text).toBe("Keep it short.");

    // Saved to the records beside the originals, and the saved files follow.
    const savedLesson = JSON.parse(folderFile(harness, "learn/learn.json")).lessons[0];
    expect(savedLesson.content.title).toBe("Why water rises");
    expect(savedLesson.translations.zh.content.title).toBe("[中文] Why water rises");
    expect(folderFile(harness, "learn/lessons/0001-why-water-rises.html")).toContain("[中文] Why water rises");
    expect(folderFile(harness, "grill/summary.md")).toContain("[中文] You know the sun's part.");
  });

  it("leaves a piece that fails twice untranslated, carries on, and Retry translates only what's missing", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    // Round 1 comes back with its Questions lost, every time.
    harness.setReply("translate", (request) =>
      request.context.piece.kind === "round" ? { questions: [] } : fakeClaudeScript(request),
    );

    const response = await sendCommand(harness, id, { type: "translateSession" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toEqual({
      command: { type: "translateSession" },
      message: "没能翻译第 1 轮。点重试会翻译还没翻译的部分。",
    });
    expect(view.translation).toEqual({ missingPieces: 1, minutes: 1 });
    expect(view.grill.rounds[0].questions[0].text).toBe("Question 1 of round 1?");
    // The pieces after it carried on.
    expect(view.grill.summary.overview).toBe("[中文] You know the sun's part.");
    expect(harness.runner.requestsFor("translate")).toHaveLength(7);

    harness.setReply("translate", fakeClaudeScript);
    const retried = await (await sendCommand(harness, id, view.error.command)).json();

    expect(translatedPieces(harness).slice(7)).toEqual([{ kind: "round", roundNumber: 1 }]);
    expect(retried.error).toBeNull();
    expect(retried.translation).toBeNull();
    expect(retried.grill.rounds[0].questions[0].text).toBe("[中文] Question 1 of round 1?");
  });

  it("names every failed piece, in English when that is the Language", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");
    await studiedEveryPiece(harness);
    await setLanguage(harness, "en");
    harness.setReply("translate", (request) =>
      request.context.piece.kind === "briefing" || request.context.piece.kind === "lesson"
        ? {}
        : fakeClaudeScript(request),
    );

    const view = await (await sendCommand(harness, id, { type: "translateSession" })).json();

    expect(view.error.message).toBe(
      "Couldn't translate the Briefing and Lesson 1. Retry translates what is still missing.",
    );
    expect(view.grill.rounds[0].questions[0].text).toBe("[EN] Question 1 of round 1?");
  });

  it("still names the pieces that failed when another error ends the run, with that error, and Retry carries on", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");
    await studiedEveryPiece(harness);
    await setLanguage(harness, "en");
    // Round 1 fails its checks twice; then Claude itself fails on the Summary.
    harness.setReply("translate", (request) => {
      if (request.context.piece.kind === "round") return { questions: [] };
      if (request.context.piece.kind === "summary") throw new Error("Claude stopped responding.");
      return fakeClaudeScript(request);
    });

    const view = await (await sendCommand(harness, id, { type: "translateSession" })).json();

    expect(view.error).toEqual({
      command: { type: "translateSession" },
      message:
        "Couldn't translate Round 1, and then translating stopped: Claude stopped responding. Retry translates what is still missing.",
    });
    expect(view.grill.sideQuestions[0].answer).toMatch(/^\[EN\] /);

    harness.setReply("translate", fakeClaudeScript);
    const retried = await (await sendCommand(harness, id, view.error.command)).json();

    expect(translatedPieces(harness).slice(-2)).toEqual([{ kind: "round", roundNumber: 1 }, { kind: "summary" }]);
    expect(retried.error).toBeNull();
    expect(retried.translation).toBeNull();
  });

  it("stops after the piece in progress when the Language is switched, keeping what is done", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    const app = harness;
    harness.setReply("translate", async (request) => {
      if (request.context.piece.kind === "lesson") await setLanguage(app, "en");
      return fakeClaudeScript(request);
    });

    const response = await sendCommand(harness, id, { type: "translateSession" });

    expect(response.status).toBe(200);
    expect(translatedPieces(harness)).toEqual(everyPiece.slice(0, 2));
    const english = await response.json();
    expect(english.error).toBeNull();
    expect(english.translation).toBeNull();
    await setLanguage(harness, "zh");
    const view = await readView(harness, id);
    expect(view.learn.lessons[0].content.title).toBe("[中文] Why water rises");
    expect(view.grill.rounds[0].questions[0].text).toBe("Question 1 of round 1?");
    // Learn's and Grill's Side questions, Round 1 and the Summary.
    expect(view.translation).toEqual({ missingPieces: 4, minutes: 2 });
  });

  it("translates only the new pieces after more study in the other Language", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    await send(harness, { type: "translateSession" });
    await setLanguage(harness, "en");
    await send(harness, { type: "answerQuiz", lessonNumber: 1, questionIndex: 1, chosenIndexes: [0] });
    await send(harness, { type: "openLesson" });
    await setLanguage(harness, "zh");
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 1, minutes: 1 });

    await send(harness, { type: "translateSession" });

    expect(translatedPieces(harness).slice(6)).toEqual([{ kind: "lesson", lessonNumber: 2 }]);
    const view = await readView(harness, id);
    expect(view.learn.lessons.map(({ content }: { content: { title: string } }) => content.title)).toEqual([
      "[中文] Why water rises",
      "[中文] Why water rises",
    ]);
    expect(view.translation).toBeNull();
  });

  it("is refused when nothing is missing in the current Language", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);

    const response = await sendCommand(harness, id, { type: "translateSession" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Nothing in this Session is left to translate." });
    expect(harness.runner.requestsFor("translate")).toHaveLength(0);
  });
});

// Holds the translation of the first piece of `kind` until the test releases it. `reached` resolves once it is sent.
function holdPiece(
  app: TestApp,
  kind: string,
): { reached: Promise<void>; aborted: Promise<void>; release: () => void } {
  let release = (): void => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let reach = (): void => {};
  const reached = new Promise<void>((resolve) => (reach = resolve));
  let cancelled = (): void => {};
  const aborted = new Promise<void>((resolve) => (cancelled = resolve));
  let held = false;
  app.setReply("translate", async (request) => {
    if (request.context.piece.kind === kind && !held) {
      held = true;
      whenAborted(request.signal, cancelled);
      reach();
      await released;
    }
    return fakeClaudeScript(request);
  });
  return { reached, aborted, release: () => release() };
}

describe("Start over", () => {
  it("drops that Mode's Translations with its progress and keeps the Briefing's and the other Mode's", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    await send(harness, { type: "translateSession" });

    await send(harness, { type: "startOver" });

    expect(JSON.parse(folderFile(harness, "grill/grill.json"))).toEqual({
      stage: "briefing",
      ideaProgress: [],
      rounds: [],
      sideQuestions: [],
    });
    const view = await readView(harness, id);
    expect(view.session.briefing.summary).toBe("[中文] Water moves between sea, sky and land.");
    expect(view.session.ideas[0].title).toBe("[中文] Evaporation");
    expect(view.learn.lessons[0].content.title).toBe("[中文] Why water rises");
    expect(view.translation).toBeNull();
  });

  it("cancels a translation working on its Mode's piece, without an error, keeping the pieces done", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    const hold = holdPiece(harness, "round");

    const translating = sendCommand(harness, id, { type: "translateSession" });
    await hold.reached;
    const startingOver = sendCommand(harness, id, { type: "startOver" });
    hold.release();
    const responses = await Promise.all([translating, startingOver]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(translatedPieces(harness)).toEqual(everyPiece.slice(0, 4));
    const view = await readView(harness, id);
    expect(view.error).toBeNull();
    expect(view.busy).toBeNull();
    expect(view.grill.rounds).toEqual([]);
    expect(view.learn.lessons[0].content.title).toBe("[中文] Why water rises");
    expect(view.learn.sideQuestions[0].answer).toMatch(/^\[中文\] /);
  });

  it("lets a translation on the other Mode's piece go on, and runs after it", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    const hold = holdPiece(harness, "round");

    const translating = sendCommand(harness, id, { type: "translateSession" });
    await hold.reached;
    const startingOver = sendCommand(harness, id, { type: "learnStartOver" });
    hold.release();
    await Promise.all([translating, startingOver]);

    expect(translatedPieces(harness)).toEqual(everyPiece);
    const view = await readView(harness, id);
    expect(view.learn.stage).toBe("briefing");
    expect(view.learn.lessons).toEqual([]);
    expect(view.grill.summary.overview).toBe("[中文] You know the sun's part.");
  });

  it("stops a translation as it reaches the pieces of the Mode starting over", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    const hold = holdPiece(harness, "lesson");

    const translating = sendCommand(harness, id, { type: "translateSession" });
    await hold.reached;
    const startingOver = sendCommand(harness, id, { type: "startOver" });
    hold.release();
    await Promise.all([translating, startingOver]);

    // Learn's pieces are done; Grill's are never sent.
    expect(translatedPieces(harness)).toEqual(everyPiece.slice(0, 3));
    const view = await readView(harness, id);
    expect(view.error).toBeNull();
    expect(view.learn.sideQuestions[0].answer).toMatch(/^\[中文\] /);
  });

  it("of either Mode cancels a translation working on the Briefing", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    const hold = holdPiece(harness, "briefing");

    const translating = sendCommand(harness, id, { type: "translateSession" });
    await hold.reached;
    const startingOver = sendCommand(harness, id, { type: "learnStartOver" });
    await hold.aborted;
    hold.release();
    await Promise.all([translating, startingOver]);

    expect(translatedPieces(harness)).toEqual(everyPiece.slice(0, 1));
    const view = await readView(harness, id);
    expect(view.error).toBeNull();
    expect(view.session.briefing.summary).toBe("Water moves between sea, sky and land.");
    // The Briefing and Grill's four pieces.
    expect(view.translation).toEqual({ missingPieces: 4, minutes: 2 });
  });
});

// Lesson 1 with a table in its first section and a line chart in its Example, numbers worked out from a formula.
const lessonWithVisuals = {
  ...lessonReply,
  sections: [
    {
      ...lessonReply.sections[0]!,
      visual: {
        kind: "table",
        summary: "Compound interest ends ahead of simple interest after 10 years.",
        sources: [{ file: "water.pdf", page: 1 }],
        workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
        columns: ["Kind", "After 10 years"],
        rows: [
          ["Simple", "£1,500"],
          ["Compound", "£1,628.89"],
        ],
      },
    },
  ],
  example: {
    ...lessonReply.example,
    visual: {
      kind: "chart",
      summary: "The balance grows faster every year.",
      sources: [{ file: "water.pdf", page: 1 }],
      workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
      chartKind: "line",
      xLabel: "Year",
      yLabel: "Balance (£)",
      xValues: ["Start", "Year 1", 2],
      series: [{ name: "Compound", values: [1000, 1050, 1102.5] }],
    },
  },
};

describe("a Lesson's Visuals", () => {
  it("are translated in their words, with every number kept", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness, lessonWithVisuals);
    await setLanguage(harness, "zh");

    await send(harness, { type: "translateSession" });

    const lessonRequest = harness.runner
      .requestsFor("translate")
      .find(({ context }) => context.piece.kind === "lesson");
    const prompt = lessonRequest?.prompt ?? "";
    expect(prompt).toContain("Keep every number in a visual exactly as it is, in digits: translate only its words.");
    const sent = JSON.parse(prompt.slice(prompt.indexOf("{")));
    // Its words; its kind, sources and values stay on the original.
    expect(sent.content.example.visual).toEqual({
      summary: "The balance grows faster every year.",
      workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
      xLabel: "Year",
      yLabel: "Balance (£)",
      xValues: ["Start", "Year 1", 2],
      series: [{ name: "Compound" }],
    });

    const [lesson] = (await readView(harness, id)).learn.lessons;
    expect(lesson.content.sections[0].visual).toEqual({
      ...lessonWithVisuals.sections[0]!.visual,
      summary: "[中文] Compound interest ends ahead of simple interest after 10 years.",
      workedOutFrom: "[中文] A = P(1 + r)^t, P = £1,000, r = 5%",
      columns: ["[中文] Kind", "[中文] After 10 years"],
      // Fake Claude leaves a number as it is.
      rows: [
        ["[中文] Simple", "£1,500"],
        ["[中文] Compound", "£1,628.89"],
      ],
    });
    expect(lesson.content.example.visual).toMatchObject({
      kind: "chart",
      xValues: ["[中文] Start", "[中文] Year 1", 2],
      series: [{ name: "[中文] Compound", values: [1000, 1050, 1102.5] }],
    });
    expect(folderFile(harness, "learn/learn.json")).toContain("[中文] Compound interest ends ahead");
  });

  it("are sent back once when a number in them changed", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness, lessonWithVisuals);
    await setLanguage(harness, "zh");
    let lessonCalls = 0;
    // The first reply rounds a cell's number.
    harness.setReply("translate", (request) => {
      const reply = fakeClaudeScript(request);
      if (request.context.piece.kind !== "lesson" || ++lessonCalls > 1) return reply;
      return JSON.parse(JSON.stringify(reply).replace("£1,628.89", "£1,629"));
    });

    await send(harness, { type: "translateSession" });

    const [first, retry] = harness.runner
      .requestsFor("translate")
      .filter(({ context }) => context.piece.kind === "lesson");
    expect(retry?.prompt).toBe(
      `${first?.prompt}\n\nYour previous reply was rejected: content.sections[0].visual.rows[1][1] must keep the number 1628.89 exactly as it is.\nReply again with valid JSON for this step.`,
    );
    const [lesson] = (await readView(harness, id)).learn.lessons;
    expect(lesson.content.sections[0].visual.rows[1]).toEqual(["[中文] Compound", "£1,628.89"]);
  });
});

// Round 1 of a Session studied in English, r1q1 made Multiple choice (A and C right) and answered with A and B, r1q2
// made Single choice and left open, and the Summary so far written.
const multiple: ChoiceParts = {
  format: "multiple",
  choices: ["Heat from the sun", "Salt in the sea", "Warm air", "Cold rocks"],
  correctIndexes: [0, 2],
  explanation: "Heat and warm air both speed it up.",
  quote,
};
const single: ChoiceParts = {
  format: "single",
  choices: ["Wind", "The sun", "The moon"],
  correctIndexes: [1],
  explanation: "The sun's heat lifts the water.",
  quote,
};

async function studiedWithChoices(app: TestApp): Promise<void> {
  await studiedInEnglish(app);
  await makeChoiceQuestion(app, id, "r1q1", multiple);
  await makeChoiceQuestion(app, id, "r1q2", single);
  await send(app, { type: "answer", questionId: "r1q1", picked: [0, 1] });
  await send(app, { type: "writeSummary" });
}

const roundRequest = (app: TestApp) =>
  app.runner.requestsFor("translate").filter(({ context }) => context.piece.kind === "round");

describe("a Round of choice Questions", () => {
  it("is translated with its options and explanations, the picks marking the same options in either Language", async () => {
    harness = await createTestApp();
    await studiedWithChoices(harness);
    await setLanguage(harness, "zh");

    await send(harness, { type: "translateSession" });

    const [request] = roundRequest(harness);
    expect(request?.prompt).toContain(
      "Each question's correctIndexes say which of its choices are right: keep every choice in its place.",
    );
    // The right options are sent beside the options; the picks and the quote are not.
    expect(request?.context.text).toEqual({
      questions: [
        {
          id: "r1q1",
          text: "Question 1 of round 1?",
          hints: [],
          choices: multiple.choices,
          correctIndexes: [0, 2],
          explanation: "Heat and warm air both speed it up.",
          feedback: "Heat and warm air both speed it up.",
        },
        {
          id: "r1q2",
          text: "Question 2 of round 1?",
          hints: [],
          choices: single.choices,
          correctIndexes: [1],
          explanation: "The sun's heat lifts the water.",
        },
        ...[3, 4, 5].map((n) => ({ id: `r1q${n}`, text: `Question ${n} of round 1?`, hints: [] })),
      ],
    });
    const chinese = await readView(harness, id);
    expect(chinese.translation).toBeNull();
    expect(chinese.grill.rounds[0].questions[0]).toMatchObject({
      choices: multiple.choices.map((choice) => `[中文] ${choice}`),
      correctIndexes: [0, 2],
      picked: [0, 1],
      explanation: "[中文] Heat and warm air both speed it up.",
      feedback: "[中文] Heat and warm air both speed it up.",
      quote,
    });
    // Saved as the Translation, with no indexes of its own.
    const saved = savedRecord(harness, "grill/grill.json").rounds[0];
    expect(saved.questions[0].choices).toEqual(multiple.choices);
    expect(saved.translations.zh.questions[0]).toEqual({
      id: "r1q1",
      text: "[中文] Question 1 of round 1?",
      hints: [],
      choices: multiple.choices.map((choice) => `[中文] ${choice}`),
      explanation: "[中文] Heat and warm air both speed it up.",
      feedback: "[中文] Heat and warm air both speed it up.",
    });
    const summaryFile = folderFile(harness, "grill/summary.md");
    expect(summaryFile).toContain("**你的回答：** [中文] Heat from the sun；[中文] Salt in the sea");
    expect(summaryFile).toContain("**正确答案：** [中文] Heat from the sun；[中文] Warm air");

    await setLanguage(harness, "en");
    const english = await readView(harness, id);
    expect(english.grill.rounds[0].questions[0]).toMatchObject({
      choices: multiple.choices,
      picked: [0, 1],
      feedback: "Heat and warm air both speed it up.",
    });
  });

  it("stays translated when a choice Question is answered in the Translation's Language", async () => {
    harness = await createTestApp();
    await studiedWithChoices(harness);
    await setLanguage(harness, "zh");
    await send(harness, { type: "translateSession" });
    // While it is open, the view hides its right options, explanation and quote in the Translation too.
    const open = (await readView(harness, id)).grill.rounds[0].questions[1];
    expect(open.choices).toEqual(single.choices.map((choice) => `[中文] ${choice}`));
    expect(open).not.toHaveProperty("correctIndexes");
    expect(open).not.toHaveProperty("explanation");
    expect(open).not.toHaveProperty("quote");

    await send(harness, { type: "answer", questionId: "r1q2", picked: [1] });

    const view = await readView(harness, id);
    expect(view.grill.rounds[0].questions[1]).toMatchObject({
      choices: single.choices.map((choice) => `[中文] ${choice}`),
      picked: [1],
      feedback: "[中文] The sun's heat lifts the water.",
    });
    expect(view.translation).toBeNull();
    await setLanguage(harness, "en");
    expect((await readView(harness, id)).grill.rounds[0].questions[1].feedback).toBe("The sun's heat lifts the water.");
  });

  type TranslatedQuestion = { choices: string[]; correctIndexes: number[] };
  it.each<[string, (question: TranslatedQuestion) => TranslatedQuestion, string]>([
    [
      "moves the options, its right options following them",
      ({ choices: [a, b, ...others], ...question }) => ({
        ...question,
        choices: [b!, a!, ...others],
        correctIndexes: [1, 2],
      }),
      "questions[0].correctIndexes[0] must stay 0 (got 1).",
    ],
    [
      "drops an option",
      (question) => ({ ...question, choices: question.choices.slice(0, 3) }),
      "questions[0].choices has 3 items; the original has 4.",
    ],
  ])("is sent back once when the reply %s", async (_case, changed, reason) => {
    harness = await createTestApp();
    await studiedWithChoices(harness);
    await setLanguage(harness, "zh");
    let roundCalls = 0;
    // The first reply changes r1q1.
    harness.setReply("translate", (request) => {
      const reply = fakeClaudeScript(request) as { questions: TranslatedQuestion[] };
      if (request.context.piece.kind !== "round" || ++roundCalls > 1) return reply;
      const [first, ...rest] = reply.questions;
      return { questions: [changed(first!), ...rest] };
    });

    await send(harness, { type: "translateSession" });

    const [first, retry] = roundRequest(harness);
    expect(retry?.prompt).toBe(
      `${first?.prompt}\n\nYour previous reply was rejected: ${reason}\nReply again with valid JSON for this step.`,
    );
    const view = await readView(harness, id);
    expect(view.grill.rounds[0].questions[0].choices[0]).toBe("[中文] Heat from the sun");
    expect(view.translation).toBeNull();
  });
});

describe("Copy, Delete and Restore", () => {
  it("Copy starts without Translations", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    await send(harness, { type: "translateSession" });

    const copied = await postSession(harness, {
      name: "Water cycle copy",
      copiedFrom: id,
      keptFileNames: ["water.pdf"],
      files: [],
    });
    expect(copied.status).toBe(201);
    await harness.whenIdle("Water cycle copy");

    const record = readFileSync(join(harness.folders.sessionsFolder, "Water cycle copy", "session.json"), "utf8");
    expect(JSON.parse(record).briefing).toEqual({ summary: "Water moves between sea, sky and land.", writtenIn: "zh" });
    expect(record).not.toContain("translations");
  });

  it("Delete and Restore keep them", async () => {
    harness = await createTestApp();
    await studiedEveryPiece(harness);
    await setLanguage(harness, "zh");
    await send(harness, { type: "translateSession" });
    const before = await readView(harness, id);

    const deleted = await harness.request(`/api/sessions/${encodeURIComponent(id)}?deleteFolder=false`, {
      method: "DELETE",
    });
    expect(deleted.status).toBe(204);
    const restored = await harness.request("/api/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: id }),
    });

    expect(restored.status).toBe(200);
    const view = await restored.json();
    expect(view.translation).toBeNull();
    expect({ ...view.session, updatedAt: null }).toEqual({ ...before.session, updatedAt: null });
    expect(view.grill).toEqual(before.grill);
    expect(view.learn).toEqual(before.learn);
  });
});
