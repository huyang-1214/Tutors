import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createTestApp,
  gatedReply,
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

const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: [1, 2, 3, 4, 5].map((n) => ({
    title: `Idea ${n}`,
    description: `What idea ${n} says.`,
    sources: [{ file: "water.pdf", page: n }],
  })),
  glossary: [{ term: "Evaporation", definition: "Water turning into vapour." }],
};

const lessonReply = {
  title: "Why water rises",
  whyItMatters: "Your class needs to see how water moves.",
  sections: [
    {
      heading: "The sun warms the sea",
      text: "Warm water turns into **vapour**.",
      sources: [{ file: "water.pdf", page: 1 }],
    },
  ],
  example: { text: "A sunny day at the sea.", source: { file: "water.pdf", page: 1 } },
  recap: ["The sun warms water.", "Vapour rises."],
  buildsOnIdeaIds: [],
  referenceEntries: [{ label: "Evaporation", text: "Sun warms water, vapour rises." }],
  quiz: [
    {
      question: "What lifts water into the sky?",
      kind: "single",
      choices: ["Heat from the sun", "Wind across the waves", "Cold air from above"],
      correctIndexes: [0],
      explanation: "The sun's heat turns water into vapour.",
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Sun warms sea", "Warm water evaporates", "Cold makes vapour", "Rain falls up"],
      correctIndexes: [0, 1],
      explanation: "Heat makes vapour; cold doesn't.",
    },
    {
      question: "Where does the vapour go?",
      kind: "single",
      choices: ["Up to clouds", "Down into rocks", "Out to space"],
      correctIndexes: [0],
      explanation: "Warm vapour rises.",
    },
    {
      question: "What warms the sea?",
      kind: "single",
      choices: ["The sun", "The moon", "The wind"],
      correctIndexes: [0],
      explanation: "The sun's heat warms the sea.",
    },
  ],
  newGlossaryTerms: [{ term: "Vapour", definition: "Water as a gas." }],
};

async function learning(app: TestApp, startWith: "grill" | "learn" = "learn"): Promise<void> {
  app.setReply("brief", () => briefReply);
  app.setReply("lesson", () => lessonReply);
  await postSession(app, { name: "Water cycle", directions: "Focus on evaporation.", files: [water], startWith });
  await app.whenIdle("Water cycle");
  if (startWith === "grill") await send(app, { type: "learnStart" });
}

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

const ideaLines = [1, 2, 3, 4, 5].map((n) => `- i${n}: Idea ${n}. What idea ${n} says.`);

describe("the first Lesson", () => {
  it("is written when the learner starts learning, on the first Key idea", async () => {
    harness = await createTestApp();
    await learning(harness);

    await send(harness, { type: "learnAcceptBriefing" });

    const [request] = harness.runner.requestsFor("lesson");
    expect(request).toMatchObject({
      mode: "learn",
      sdkSessionId: "scripted-conversation-1",
      context: { lessonNumber: 1, idea: { id: "i1", title: "Idea 1" }, lessonsDone: [] },
    });
    expect(request?.prompt).toBe(
      [
        "Step: lesson for key idea i1.",
        "Directions from the learner: Focus on evaporation.",
        "Key ideas:",
        ...ideaLines,
        "Lessons done so far: (none).",
        "Grill statuses: Grill hasn't questioned the learner yet.",
        "Teach i1: Idea 1. What idea 1 says.",
        'Its source locations: [{"file":"water.pdf","page":1}].',
        "Write exactly 4 quiz questions.",
        ...lessonVisualLines,
        "Glossary so far: Evaporation. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Return the lesson JSON.",
      ].join("\n"),
    );
    const view = await readView(harness, "Water cycle");
    expect(view.learn.stage).toBe("active");
    expect(view.learn.lessons).toHaveLength(1);
    const [lesson] = view.learn.lessons;
    expect(lesson).toMatchObject({
      number: 1,
      kind: "idea",
      ideaIds: ["i1"],
      fileName: "0001-why-water-rises.html",
      content: {
        title: "Why water rises",
        whyItMatters: "Your class needs to see how water moves.",
        sections: lessonReply.sections,
        example: lessonReply.example,
        recap: lessonReply.recap,
        buildsOnIdeaIds: [],
        referenceEntries: lessonReply.referenceEntries,
      },
    });
    expect(view.session.glossary.map(({ term }: { term: string }) => term)).toEqual(["Evaporation", "Vapour"]);
  });

  it("keeps each Quiz question with its choices shuffled and its correct choices moved with them", async () => {
    harness = await createTestApp();
    await learning(harness);

    await send(harness, { type: "learnAcceptBriefing" });

    const [lesson] = (await readView(harness, "Water cycle")).learn.lessons;
    lesson.quiz.forEach((question: { choices: string[]; correctIndexes: number[] }, index: number) => {
      const asWritten = lessonReply.quiz[index]!;
      expect([...question.choices].sort()).toEqual([...asWritten.choices].sort());
      expect(question.correctIndexes.map((correct) => question.choices[correct]).sort()).toEqual(
        asWritten.correctIndexes.map((correct) => asWritten.choices[correct]).sort(),
      );
      expect(question).not.toHaveProperty("chosenIndexes");
    });
    // The order is the app's, the same every time the Lesson is read.
    expect((await readView(harness, "Water cycle")).learn.lessons[0].quiz).toEqual(lesson.quiz);
  });

  it("is on the idea the learner came for", async () => {
    harness = await createTestApp();
    await learning(harness);

    await send(harness, { type: "learnAcceptBriefing", ideaId: "i3" });

    expect(harness.runner.requestsFor("lesson")[0]?.context.idea.id).toBe("i3");
    expect((await readView(harness, "Water cycle")).learn.lessons[0].ideaIds).toEqual(["i3"]);
  });

  it("is on the idea Grill found weakest, and the prompt says where Grill found each", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");
    await send(harness, { type: "acceptBriefing" });
    // Fake Claude counts an Answer under 20 characters wrong: i3 is missed.
    await send(harness, { type: "answer", questionId: "r1q3", answer: "No idea." });

    await send(harness, { type: "learnAcceptBriefing" });

    const [request] = harness.runner.requestsFor("lesson");
    expect(request?.context.idea.id).toBe("i3");
    expect(request?.prompt).toContain(
      "\nGrill statuses: i1 unseen, i2 unseen, i3 missed, i4 unseen, i5 unseen.\nTeach i3: Idea 3. What idea 3 says.\n",
    );
  });

  it("starts Learn's conversation with /teach and the Session's context when it is Learn's first call", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");

    await send(harness, { type: "learnAcceptBriefing" });

    const [request] = harness.runner.requestsFor("lesson");
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.prompt.startsWith("/teach Step: lesson for key idea i1.\n")).toBe(true);
    expect(request?.prompt).toContain(
      ["Return the lesson JSON.", "", "This conversation continues an existing session."].join("\n"),
    );
    expect((await readView(harness, "Water cycle")).learn.sdkSessionId).toBe("scripted-conversation-2");
  });

  it("says Claude is writing it while it does", async () => {
    harness = await createTestApp();
    await learning(harness);
    const gate = gatedReply(lessonReply);
    harness.setReply("lesson", gate.reply);

    const sent = sendCommand(harness, "Water cycle", { type: "learnAcceptBriefing" });
    await gate.reached;

    const view = await readView(harness, "Water cycle");
    expect(view.busy).toEqual({ command: { type: "learnAcceptBriefing" }, message: "Writing your lesson…" });
    expect(view.learn.stage).toBe("active");
    gate.release();
    await sent;
  });

  it("failing twice keeps Learn started, and Retry writes the Lesson only", async () => {
    harness = await createTestApp();
    await learning(harness);
    harness.setReply("lesson", () => ({ title: "No quiz" }));

    await send(harness, { type: "learnAcceptBriefing" });

    const failed = await readView(harness, "Water cycle");
    expect(failed.learn).toMatchObject({ stage: "active", lessons: [] });
    expect(failed.error.command).toEqual({ type: "openLesson", ideaId: "i1" });
    expect(failed.error.message).toMatch(/^Claude's lesson reply was invalid twice: /);

    harness.setReply("lesson", () => lessonReply);
    await send(harness, failed.error.command);

    const retried = await readView(harness, "Water cycle");
    expect(retried.error).toBeNull();
    expect(retried.learn.lessons.map(({ ideaIds }: { ideaIds: string[] }) => ideaIds)).toEqual([["i1"]]);
    expect(harness.runner.requestsFor("findSources")).toHaveLength(0);
  });
});

describe("opening a Lesson", () => {
  it("writes the next Lesson, numbered after the last, building on the Lessons written so far", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnAcceptBriefing" });
    harness.setReply("lesson", () => ({ ...lessonReply, title: "Clouds form", buildsOnIdeaIds: ["i1"] }));

    await send(harness, { type: "openLesson", ideaId: "i4" });

    const second = harness.runner.requestsFor("lesson")[1];
    expect(second?.context).toEqual({
      lessonNumber: 2,
      idea: { id: "i4", title: "Idea 4", sources: [{ file: "water.pdf", page: 4 }] },
      lessonsDone: [{ ideaId: "i1", title: "Why water rises" }],
    });
    expect(second?.prompt).toContain("\nLessons done so far: i1 (Why water rises).\n");
    const lessons = (await readView(harness, "Water cycle")).learn.lessons;
    expect(lessons.map(({ number, fileName }: { number: number; fileName: string }) => [number, fileName])).toEqual([
      [1, "0001-why-water-rises.html"],
      [2, "0002-clouds-form.html"],
    ]);
  });

  it("picks the first idea without a Lesson when none is named", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnAcceptBriefing" });

    await send(harness, { type: "openLesson" });

    expect(harness.runner.requestsFor("lesson")[1]?.context.idea.id).toBe("i2");
  });

  it.each([
    ["an idea that has a Lesson", { type: "openLesson", ideaId: "i1" }, "There is already a lesson on i1."],
    ["an idea the Session doesn't have", { type: "openLesson", ideaId: "i9" }, "There is no key idea i9."],
  ])("refuses %s, with no Claude call", async (_case, command, error) => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnAcceptBriefing" });

    const response = await send(harness, command);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
  });

  it.each([
    ["before Learn starts", "grill", false, "Learn hasn't started yet."],
    ["at the Briefing", "learn", false, "Start learning from the Briefing first."],
  ] as const)("is refused %s", async (_case, startWith, _accepted, error) => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    await postSession(harness, { name: "Water cycle", files: [water], startWith });
    await harness.whenIdle("Water cycle");

    const response = await send(harness, { type: "openLesson" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
  });
});

describe("the Quiz length", () => {
  it("is read as each Lesson is written, so a change applies to the next one", async () => {
    harness = await createTestApp();
    await learning(harness);
    await setQuizLength(harness, 3);
    harness.setReply("lesson", () => ({ ...lessonReply, quiz: lessonReply.quiz.slice(0, 3) }));

    await send(harness, { type: "learnAcceptBriefing" });
    await setQuizLength(harness, 2);
    harness.setReply("lesson", () => ({ ...lessonReply, title: "Clouds form", quiz: lessonReply.quiz.slice(0, 2) }));
    await send(harness, { type: "openLesson" });

    const prompts = harness.runner.requestsFor("lesson").map(({ prompt }) => prompt);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("\nWrite exactly 3 quiz questions.\n");
    expect(prompts[1]).toContain("\nWrite exactly 2 quiz questions.\n");
    const lessons = (await readView(harness, "Water cycle")).learn.lessons;
    expect(lessons.map(({ quiz }: { quiz: unknown[] }) => quiz.length)).toEqual([3, 2]);
  });

  it.each([2, 3, 4])("leaves a Lesson saved with %i questions as it is", async (count) => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnAcceptBriefing" });
    const learnFile = join(harness.folders.sessionsFolder, "Water cycle", "learn", "learn.json");
    const saved = JSON.parse(readFileSync(learnFile, "utf8"));
    saved.lessons[0].quiz = saved.lessons[0].quiz.slice(0, count);
    writeFileSync(learnFile, JSON.stringify(saved));

    await setQuizLength(harness, 6);
    harness.restart();

    expect((await readView(harness, "Water cycle")).learn.lessons[0].quiz).toEqual(saved.lessons[0].quiz);
  });

  it.each([1, 8])("can be %i question(s), which the Lesson is written with at once", async (quizLength) => {
    harness = await createTestApp();
    await learning(harness);
    await setQuizLength(harness, quizLength);
    const quiz = Array.from({ length: quizLength }, (_, index) => lessonReply.quiz[index % 4]);
    harness.setReply("lesson", () => ({ ...lessonReply, quiz }));

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
    expect((await readView(harness, "Water cycle")).learn.lessons[0].quiz).toHaveLength(quizLength);
  });
});

describe("the lesson reply checks", () => {
  it("retries a Quiz whose single question has two correct choices, and fails after the second", async () => {
    harness = await createTestApp();
    await learning(harness);
    const broken = {
      ...lessonReply,
      quiz: [{ ...lessonReply.quiz[0], correctIndexes: [0, 1] }, ...lessonReply.quiz.slice(1)],
    };
    harness.setReply("lesson", () => broken);

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    const problem = "quiz question 1 is single, so it needs exactly one correct choice (got 2).";
    expect(
      requests[1]?.prompt.endsWith(
        `Your previous reply was rejected: ${problem}\nReply again with valid JSON for this step.`,
      ),
    ).toBe(true);
    expect((await readView(harness, "Water cycle")).error.message).toBe(
      `Claude's lesson reply was invalid twice: ${problem}`,
    );
  });

  it("asks once more for choices of equal length, then accepts the Lesson as it comes", async () => {
    harness = await createTestApp();
    await learning(harness);
    const uneven = {
      ...lessonReply,
      quiz: [
        { ...lessonReply.quiz[0], choices: ["Heat from the sun", "Wind", "Cold air from above"] },
        ...lessonReply.quiz.slice(1),
      ],
    };
    harness.setReply("lesson", () => uneven);

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: quiz question 1 has choices of 4, 1, 4 words: give every choice the same number of words",
    );
    expect((await readView(harness, "Water cycle")).learn.lessons).toHaveLength(1);
  });

  it("counts each Han character as a word, so unequal Chinese choices are asked for once more", async () => {
    harness = await createTestApp();
    await learning(harness);
    const uneven = {
      ...lessonReply,
      quiz: [{ ...lessonReply.quiz[0], choices: ["太阳的热量", "风", "上方的冷空气"] }, ...lessonReply.quiz.slice(1)],
    };
    harness.setReply("lesson", () => uneven);

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: quiz question 1 has choices of 5, 1, 6 words: give every choice the same number of words",
    );
  });

  it("asks once more for as many questions as the Quiz length, then accepts the Lesson as it comes", async () => {
    harness = await createTestApp();
    await learning(harness);
    harness.setReply("lesson", () => ({ ...lessonReply, quiz: lessonReply.quiz.slice(0, 2) }));

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(
      requests[1]?.prompt.endsWith(
        "Your previous reply was rejected: the quiz has 2 questions: write exactly 4.\nReply again with valid JSON for this step.",
      ),
    ).toBe(true);
    expect((await readView(harness, "Water cycle")).learn.lessons[0].quiz).toHaveLength(2);
  });

  it("names every problem in the one retry: the question count and unequal choices", async () => {
    harness = await createTestApp();
    await learning(harness);
    harness.setReply("lesson", () => ({
      ...lessonReply,
      quiz: [{ ...lessonReply.quiz[0], choices: ["Heat from the sun", "Wind", "Cold air from above"] }],
    }));

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")[1]?.prompt).toContain(
      "Your previous reply was rejected: the quiz has 1 question: write exactly 4. quiz question 1 has choices of 4, 1, 4 words: give every choice the same number of words.",
    );
  });

  it("accepts Chinese choices with the same number of characters at once", async () => {
    harness = await createTestApp();
    await learning(harness);
    const even = {
      ...lessonReply,
      quiz: [
        { ...lessonReply.quiz[0], choices: ["太阳的热量", "海上的大风", "上方冷空气"] },
        ...lessonReply.quiz.slice(1),
      ],
    };
    harness.setReply("lesson", () => even);

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
  });
});
