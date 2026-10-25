import { afterEach, describe, expect, it } from "vitest";
import type { Language, Mode } from "../../shared/schemas";
import { grillInstructions, learnInstructions } from "../claude/instructions";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

// Copied from the spec, so a change to the app's copy fails here.
const languageInstruction =
  "Language: write everything you produce for the learner in Simplified Chinese (简体中文): summaries, Key idea titles and descriptions, glossary terms and definitions, lessons, quizzes, questions, hints, feedback, answers, simpler versions and summaries. Keep every quote from the documents exactly as it appears there, in its own language. When a term comes from documents in another language, write the Chinese term followed by the documents' own term in brackets the first time you use it, for example 复利 (compound interest); in the glossary, the term is the Chinese term alone and its definition starts with the documents' term in brackets. When asked to say something more simply, use short, plain Chinese sentences; rules about simplified English do not apply. The learner may write in Chinese or English: judge the meaning, never the language. JSON keys, ids and fixed values stay exactly as specified.";

const modeInstructions: Record<Mode, string> = { grill: grillInstructions, learn: learnInstructions };

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

function setLanguage(app: TestApp, language: Language): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ language }),
  });
}

async function send(app: TestApp, id: string, command: unknown): Promise<void> {
  expect((await sendCommand(app, id, command)).status).toBe(200);
  await app.whenIdle(id);
}

// A Session started in `mode` past its Briefing, cut to its first `count` Key ideas plus one the learner added, which
// the next step looks up (findSources).
async function briefed(app: TestApp, id: string, mode: Mode, count: number): Promise<void> {
  await postSession(app, { name: id, files: [water], startWith: mode });
  await app.whenIdle(id);
  const ideas = (await readView(app, id)).session.ideas.slice(0, count);
  await send(app, id, { type: "updateBriefing", ideas: [...ideas, { title: "Rain", description: "Clouds drop it." }] });
}

// Every Grill step, Simplify and Compact, on fake Claude's replies.
async function everyGrillStep(app: TestApp): Promise<void> {
  const id = "Grill session";
  await briefed(app, id, "grill", 4);
  await send(app, id, { type: "acceptBriefing" });
  await send(app, id, { type: "simplify", target: { kind: "briefing" } });
  await send(app, id, { type: "hint", questionId: "r1q1" });
  await send(app, id, { type: "answer", questionId: "r1q1", answer: "Too short." });
  await send(app, id, { type: "giveUp", questionId: "r1q2" });
  await send(app, id, { type: "sideQuestion", question: "What are clouds?" });
  await send(app, id, { type: "writeSummary" });
  await send(app, id, { type: "compact" });
}

// Every Learn step, Simplify and Compact, on fake Claude's replies: two Lessons, the Review lesson, an answer worked
// into Lesson 1.
async function everyLearnStep(app: TestApp): Promise<void> {
  const id = "Learn session";
  await briefed(app, id, "learn", 1);
  await send(app, id, { type: "learnAcceptBriefing" });
  await send(app, id, { type: "openLesson" });
  for (const lesson of [1, 2]) {
    await send(app, id, { type: "answerQuiz", lessonNumber: lesson, questionIndex: 0, chosenIndexes: [0] });
    await send(app, id, { type: "answerQuiz", lessonNumber: lesson, questionIndex: 1, chosenIndexes: [0, 1] });
  }
  await send(app, id, { type: "openReviewLesson" });
  await send(app, id, { type: "learnSideQuestion", question: "Why does warm air rise?", lessonNumber: 1 });
  await send(app, id, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });
  await send(app, id, { type: "learnSimplify", target: { kind: "briefing" } });
  await send(app, id, { type: "learnCompact" });
}

const stepsByMode: Record<Mode, string[]> = {
  grill: ["brief", "findSources", "buildRound", "simplify", "hint", "grade", "explain", "sideQuestion", "summarize"],
  learn: ["brief", "findSources", "lesson", "reviewLesson", "sideQuestion", "simplify"],
};

// What each request of `mode` carried: its step (or "compact"), its Language and instructions, and whether it resumed
// a conversation.
function sent(app: TestApp, mode: Mode) {
  return [
    ...app.runner.requests.map(({ step, ...request }) => ({ step: step as string, ...request })),
    ...app.runner.compactRequests.map((request) => ({ step: "compact", ...request })),
  ]
    .filter((request) => request.mode === mode)
    .map(({ step, language, instructions, sdkSessionId }) => ({
      step,
      language,
      instructions,
      resumed: sdkSessionId !== undefined,
    }));
}

describe("Claude writes in the Language", () => {
  it.each<[Mode, (app: TestApp) => Promise<void>]>([
    ["grill", everyGrillStep],
    ["learn", everyLearnStep],
  ])(
    "with 中文, adds exactly the Language instruction to every %s step's instructions, resumes and Compact included",
    async (mode, everyStep) => {
      harness = await createTestApp();
      await setLanguage(harness, "zh");

      await everyStep(harness);

      const requests = sent(harness, mode);
      expect(new Set(requests.map(({ step }) => step))).toEqual(new Set([...stepsByMode[mode], "compact"]));
      expect(requests.some(({ resumed }) => resumed)).toBe(true);
      for (const request of requests) {
        expect(request).toMatchObject({
          language: "zh",
          instructions: `${modeInstructions[mode]}\n\n${languageInstruction}`,
        });
      }
    },
  );

  it.each<[Mode, (app: TestApp) => Promise<void>]>([
    ["grill", everyGrillStep],
    ["learn", everyLearnStep],
  ])("with English, sends every %s step the Mode's instructions alone", async (mode, everyStep) => {
    harness = await createTestApp();

    await everyStep(harness);

    const requests = sent(harness, mode);
    expect(new Set(requests.map(({ step }) => step))).toEqual(new Set([...stepsByMode[mode], "compact"]));
    for (const request of requests) {
      expect(request).toMatchObject({ language: "en", instructions: modeInstructions[mode] });
    }
  });

  it("takes effect in a Claude conversation that started in English, from its next call", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    await setLanguage(harness, "zh");
    await send(harness, "Water cycle", { type: "acceptBriefing" });

    const [brief] = harness.runner.requestsFor("brief");
    const [round] = harness.runner.requestsFor("buildRound");
    expect(brief).toMatchObject({ language: "en", instructions: grillInstructions });
    expect(round?.sdkSessionId).toBe("scripted-conversation-1");
    expect(round).toMatchObject({ language: "zh", instructions: `${grillInstructions}\n\n${languageInstruction}` });
  });

  it("leaves a running call in the Language it started with, its retry included, and changes the next one", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");
    await send(harness, "Water cycle", { type: "acceptBriefing" });
    // The Language is switched while the first grading attempt is held; its reply is then rejected, so the retry is
    // asked for after the switch.
    const gate = gatedReply({ feedback: "No verdicts." });
    let attempts = 0;
    harness.setReply("grade", async (request) => {
      attempts++;
      if (attempts === 1) return gate.reply();
      return { verdicts: [{ ideaId: request.context.ideas[0]?.id, verdict: "correct" }], feedback: "Yes." };
    });

    const grading = sendCommand(harness, "Water cycle", {
      type: "answer",
      questionId: "r1q1",
      answer: "The sun heats the water into vapour.",
    });
    await gate.reached;
    expect((await setLanguage(harness, "zh")).status).toBe(200);
    gate.release();
    expect((await grading).status).toBe(200);
    await send(harness, "Water cycle", {
      type: "answer",
      questionId: "r1q2",
      answer: "The vapour cools and becomes clouds.",
    });

    expect(harness.runner.requestsFor("grade").map(({ language }) => language)).toEqual(["en", "en", "zh"]);
    expect(harness.runner.requestsFor("grade").map(({ instructions }) => instructions)).toEqual([
      grillInstructions,
      grillInstructions,
      `${grillInstructions}\n\n${languageInstruction}`,
    ]);
  });
});
