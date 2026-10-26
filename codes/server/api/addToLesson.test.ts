import { afterEach, describe, expect, it } from "vitest";
import { fakeClaudeScript } from "../claude/fakeClaudeScript";
import {
  answerEveryQuestion,
  createTestApp,
  lessonVisualLines,
  postSession,
  readView,
  sendCommand,
  setQuizLength,
  type TestApp,
} from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

// Learn on the first `count` Key ideas, the first Lesson written and answered, and one question asked about it.
async function asked(app: TestApp, count = 5): Promise<void> {
  await postSession(app, { name: "Water cycle", directions: "Focus on rain.", files: [water], startWith: "learn" });
  await app.whenIdle("Water cycle");
  if (count < 5) {
    const ideas = (await readView(app, "Water cycle")).session.ideas.slice(0, count);
    await send(app, { type: "updateBriefing", ideas });
  }
  await send(app, { type: "learnAcceptBriefing" });
  await answer(app, 1);
  app.setReply("sideQuestion", () => ({ answer: "Warm air holds more vapour.", isHint: false }));
  await send(app, { type: "learnSideQuestion", question: "Why does warm air matter?", lessonNumber: 1 });
}

const answer = (app: TestApp, lessonNumber: number) => answerEveryQuestion(app, "Water cycle", lessonNumber);

describe("Add to this lesson", () => {
  it("rewrites the Lesson in Learn's conversation with the answer worked in and marked, and a new Quiz", async () => {
    harness = await createTestApp();
    await asked(harness);
    const before = (await readView(harness, "Water cycle")).learn.lessons[0];

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const request = harness.runner.requestsFor("lesson").at(-1);
    expect(request).toMatchObject({
      sdkSessionId: "scripted-conversation-1",
      context: { lessonNumber: 1, idea: { id: "i1" }, addingAnswerTo: "Why does warm air matter?" },
    });
    expect(request?.prompt).toBe(
      [
        "Step: rewrite lesson 1 (key idea i1).",
        "Directions from the learner: Focus on rain.",
        "The learner asked this and found your answer helpful:",
        "Question: Why does warm air matter?",
        "Answer: Warm air holds more vapour.",
        `The lesson as it stands: ${JSON.stringify(before.content)}`,
        "Rewrite the lesson with the answer's point worked in where it fits best: inside the section it belongs to, or a new section if none fits. Keep the rest as it is unless it must change to fit.",
        "Set addedFromQuestion: true on each section that now carries the point, and on no other section.",
        "Write a new quiz on the lesson, following the quiz rules; it need not cover the added point.",
        "Write exactly 4 quiz questions.",
        ...lessonVisualLines,
        "Glossary so far: Placeholder. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
    const [lesson] = (await readView(harness, "Water cycle")).learn.lessons;
    expect(lesson).toMatchObject({ number: 1, fileName: before.fileName });
    expect(
      lesson.content.sections.map(({ addedFromQuestion }: { addedFromQuestion?: boolean }) => addedFromQuestion),
    ).toEqual([true, undefined]);
    expect(lesson.quiz.every((question: { chosenIndexes?: number[] }) => question.chosenIndexes === undefined)).toBe(
      true,
    );
    const page = await (await harness.request(`/api/sessions/Water%20cycle/learn/lessons/${before.fileName}`)).text();
    expect(page).toContain('<span class="added">✚ added from your question</span>');
  });

  it("gives Claude the simpler version too, when there is one", async () => {
    harness = await createTestApp();
    await asked(harness);
    harness.setReply("simplify", () => ({ simpler: "Warm air carries more water." }));
    await send(harness, { type: "learnSimplify", target: { kind: "sideAnswer", sideQuestionIndex: 0 } });

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    expect(harness.runner.requestsFor("lesson").at(-1)?.prompt).toContain(
      "\nAnswer: Warm air holds more vapour.\nYour simpler version of it: Warm air carries more water.\nThe lesson as it stands: ",
    );
  });

  it("asks once more when no section is marked, then accepts the Lesson as it comes", async () => {
    harness = await createTestApp();
    await asked(harness);
    const unmarked = harness.runner.requestsFor("lesson").length;
    harness.setReply("lesson", (request) => ({
      title: "Rewritten",
      whyItMatters: "Why.",
      sections: [{ heading: "Heat", text: "Heat lifts water.", sources: [{ file: "water.pdf", page: 1 }] }],
      example: { text: "A sunny day." },
      recap: ["Heat.", "Vapour."],
      buildsOnIdeaIds: [],
      referenceEntries: [],
      quiz: [0, 1, 2, 3].map(() => ({
        question: `About ${request.context.idea.id}?`,
        kind: "single",
        choices: ["One choice here", "Two choice here", "Red choice here"],
        correctIndexes: [0],
        explanation: "Because.",
      })),
    }));

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const retry = harness.runner.requestsFor("lesson")[unmarked + 1];
    expect(retry?.prompt).toContain(
      "Your previous reply was rejected: no section has addedFromQuestion: true; set it on each section that now carries the answer's point.",
    );
    expect((await readView(harness, "Water cycle")).learn.lessons[0].content.title).toBe("Rewritten");
  });

  it("writes the new Quiz with the Quiz length as it is now", async () => {
    harness = await createTestApp();
    await asked(harness);
    await setQuizLength(harness, 2);
    const before = harness.runner.requestsFor("lesson").length;

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const rewrites = harness.runner.requestsFor("lesson").slice(before);
    expect(rewrites).toHaveLength(1);
    expect(rewrites[0]?.prompt).toContain("\nWrite exactly 2 quiz questions.\n");
    expect((await readView(harness, "Water cycle")).learn.lessons[0].quiz).toHaveLength(2);
  });

  it("asks once more for the Quiz length's count with any other problem, then accepts the Lesson as it comes", async () => {
    harness = await createTestApp();
    await asked(harness);
    const before = harness.runner.requestsFor("lesson").length;
    harness.setReply("lesson", (request) => {
      const written = fakeClaudeScript(request) as { sections: object[]; quiz: unknown[] };
      return {
        ...written,
        sections: written.sections.map((section) => ({ ...section, addedFromQuestion: false })),
        quiz: written.quiz.slice(0, 1),
      };
    });

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const rewrites = harness.runner.requestsFor("lesson").slice(before);
    expect(rewrites).toHaveLength(2);
    expect(rewrites[1]?.prompt).toContain(
      "Your previous reply was rejected: no section has addedFromQuestion: true; set it on each section that now carries the answer's point. the quiz has 1 question: write exactly 4.\n",
    );
    expect((await readView(harness, "Water cycle")).learn.lessons[0].quiz).toHaveLength(1);
  });

  it("rewrites a Review lesson with its connection rules", async () => {
    harness = await createTestApp();
    await asked(harness, 2);
    await send(harness, { type: "openLesson" });
    await answer(harness, 2);
    await send(harness, { type: "openReviewLesson" });

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 3, sideQuestionIndex: 0 });

    const request = harness.runner.requestsFor("reviewLesson").at(-1);
    expect(request?.context).toMatchObject({
      lessonNumber: 3,
      reviewNumber: 1,
      reviewCount: 1,
      addingAnswerTo: "Why does warm air matter?",
    });
    expect(request?.prompt.startsWith("Step: rewrite lesson 3 (a review lesson on i1, i2).\n")).toBe(true);
    expect(request?.prompt).toContain(
      "\nEvery quiz question involves at least two of these ideas and lists them in ideaIds.\nWrite a new quiz on the lesson",
    );
    const review = (await readView(harness, "Water cycle")).learn.lessons[2];
    expect(review.content.sections[0]).toMatchObject({ addedFromQuestion: true, ideaIds: ["i1", "i2"] });
  });

  it.each([
    [
      "a Side question that isn't there",
      { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 3 },
      "There is no such Side question.",
    ],
    [
      "a Lesson that doesn't exist",
      { type: "addAnswerToLesson", lessonNumber: 7, sideQuestionIndex: 0 },
      "There is no lesson 7.",
    ],
  ])("refuses %s, with no Claude call", async (_case, command, error) => {
    harness = await createTestApp();
    await asked(harness);
    const asks = harness.runner.requests.length;

    const response = await send(harness, command);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(harness.runner.requests).toHaveLength(asks);
  });

  it("is refused once Learn has finished", async () => {
    harness = await createTestApp();
    await asked(harness, 1);

    const response = await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    expect(await response.json()).toEqual({ error: "Lessons can be written again only while Learn is going." });
  });
});
