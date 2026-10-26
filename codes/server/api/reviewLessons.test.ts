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

// Learn on a Session cut to the first `count` placeholder Key ideas, past its Briefing.
async function learningIdeas(app: TestApp, count: number): Promise<void> {
  await postSession(app, { name: "Water cycle", directions: "Focus on rain.", files: [water], startWith: "learn" });
  await app.whenIdle("Water cycle");
  const ideas = (await readView(app, "Water cycle")).session.ideas.slice(0, count);
  await send(app, { type: "updateBriefing", ideas });
}

// Answers every question of every Lesson so far.
async function answerAll(app: TestApp): Promise<void> {
  for (const lesson of (await readView(app, "Water cycle")).learn.lessons) {
    await answerEveryQuestion(app, "Water cycle", lesson.number);
  }
}

describe("Review lessons", () => {
  it("take Learn from its Briefing to Finished: every idea's Lesson done, then the Review lesson done", async () => {
    harness = await createTestApp();
    await learningIdeas(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await send(harness, { type: "openLesson" });
    await answerAll(harness);

    await send(harness, { type: "openReviewLesson" });

    const [request] = harness.runner.requestsFor("reviewLesson");
    expect(request?.context).toEqual({
      lessonNumber: 3,
      reviewNumber: 1,
      reviewCount: 1,
      ideas: [
        { id: "i1", title: "Placeholder idea 1" },
        { id: "i2", title: "Placeholder idea 2" },
      ],
    });
    expect(request?.prompt).toBe(
      [
        "Step: review lesson 1 of 1.",
        "Directions from the learner: Focus on rain.",
        "The learner has done a lesson on each of these key ideas. Connect them:",
        "- i1: Placeholder idea 1. Fake Claude's key idea 1, standing in for one the documents would give.",
        "- i2: Placeholder idea 2. Fake Claude's key idea 2, standing in for one the documents would give.",
        "Each section connects 2 to 3 of these ideas (how they depend on, trade off against or build on each other) and lists their ids in ideaIds; together the sections cover every idea at least once.",
        "Every quiz question involves at least two of these ideas and lists them in ideaIds.",
        'referenceEntries: one line each on how the ideas fit together, for a "how it all fits together" sheet.',
        "Write exactly 4 quiz questions.",
        ...lessonVisualLines,
        "Glossary so far: Placeholder. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Return the review lesson JSON.",
      ].join("\n"),
    );
    const written = (await readView(harness, "Water cycle")).learn;
    expect(written.stage).toBe("active");
    expect(written.lessons.at(-1)).toMatchObject({ number: 3, kind: "review", ideaIds: ["i1", "i2"] });
    expect(written.lessons.at(-1).content.sections[0].ideaIds).toEqual(["i1", "i2"]);

    await answerAll(harness);

    expect((await readView(harness, "Water cycle")).learn.stage).toBe("finished");
    const home = await (await harness.request("/api/sessions")).json();
    expect(home.sessions[0]).toMatchObject({ learnStage: "finished", lessonsDoneCount: 2 });
  });

  it("are written group by group, as few as hold six ideas each", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water], startWith: "learn" });
    await harness.whenIdle("Water cycle");
    const ideas = (await readView(harness, "Water cycle")).session.ideas;
    await send(harness, {
      type: "updateBriefing",
      ideas: [...ideas, { title: "Rain", description: "" }, { title: "Snow", description: "" }],
    });
    await send(harness, { type: "learnAcceptBriefing" });
    for (let lesson = 2; lesson <= 7; lesson++) await send(harness, { type: "openLesson" });
    await answerAll(harness);

    await send(harness, { type: "openReviewLesson" });
    await send(harness, { type: "openReviewLesson" });

    const groups = harness.runner.requestsFor("reviewLesson").map(({ context }) => context.ideas.map(({ id }) => id));
    expect(groups).toEqual([
      ["i1", "i2", "i3", "i4"],
      ["i5", "i6", "i7"],
    ]);
    expect(harness.runner.requestsFor("reviewLesson")[1]?.prompt.startsWith("Step: review lesson 2 of 2.\n")).toBe(
      true,
    );
    const refused = await send(harness, { type: "openReviewLesson" });
    expect(await refused.json()).toEqual({ error: "Every review lesson is written." });
  });

  it("have as many quiz questions as the Quiz length when each is written", async () => {
    harness = await createTestApp();
    await learningIdeas(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await send(harness, { type: "openLesson" });
    await answerAll(harness);
    await setQuizLength(harness, 3);

    await send(harness, { type: "openReviewLesson" });

    const requests = harness.runner.requestsFor("reviewLesson");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.prompt).toContain("\nWrite exactly 3 quiz questions.\n");
    const lessons = (await readView(harness, "Water cycle")).learn.lessons;
    expect(lessons.map(({ quiz }: { quiz: unknown[] }) => quiz.length)).toEqual([4, 4, 3]);
  });

  it("are asked once more for the Quiz length's count, then kept as they come", async () => {
    harness = await createTestApp();
    await learningIdeas(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await send(harness, { type: "openLesson" });
    await answerAll(harness);
    await setQuizLength(harness, 5);
    harness.setReply("reviewLesson", (request) => {
      const written = fakeClaudeScript(request) as { quiz: unknown[] };
      return { ...written, quiz: written.quiz.slice(0, 2) };
    });

    await send(harness, { type: "openReviewLesson" });

    const requests = harness.runner.requestsFor("reviewLesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: the quiz has 2 questions: write exactly 5.",
    );
    expect((await readView(harness, "Water cycle")).learn.lessons[2].quiz).toHaveLength(2);
  });

  it("are refused, with no Claude call, until every idea's Lesson is done", async () => {
    harness = await createTestApp();
    await learningIdeas(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await send(harness, { type: "openLesson" });

    const response = await send(harness, { type: "openReviewLesson" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Finish every key idea's lesson first." });
    expect(harness.runner.requestsFor("reviewLesson")).toHaveLength(0);
  });

  it("are asked again when a section connects a single idea, and fail after the second", async () => {
    harness = await createTestApp();
    await learningIdeas(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await send(harness, { type: "openLesson" });
    await answerAll(harness);
    harness.setReply("reviewLesson", (request) => {
      const reply = {
        title: "Review",
        whyItMatters: "Why.",
        sections: [{ heading: "Alone", text: "One idea.", sources: [{ file: "water.pdf" }], ideaIds: ["i1"] }],
        example: { text: "E." },
        recap: ["R.", "S."],
        buildsOnIdeaIds: [],
        referenceEntries: [],
        quiz: [0, 1, 2, 3].map(() => ({
          question: "Which?",
          kind: "single",
          choices: ["One choice", "Two choice", "Red choice"],
          correctIndexes: [0],
          explanation: "Because.",
          ideaIds: request.context.ideas.map(({ id }) => id),
        })),
      };
      return reply;
    });

    await send(harness, { type: "openReviewLesson" });

    const problem = "section 1 connects 1 idea: each section connects 2 to 3 of them.";
    expect(harness.runner.requestsFor("reviewLesson")[1]?.prompt).toContain(
      `Your previous reply was rejected: ${problem}`,
    );
    expect((await readView(harness, "Water cycle")).error.message).toBe(
      `Claude's reviewLesson reply was invalid twice: ${problem}`,
    );
  });
});
