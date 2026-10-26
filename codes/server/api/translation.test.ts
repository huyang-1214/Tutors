import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Lesson, Round } from "../../shared/schemas";
import { withTranslation } from "../../shared/translations";
import { createTestApp, postSession, readEvents, readView, sendCommand, setLanguage, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const id = "Water cycle";
const water = { name: "water.pdf", content: "%PDF-1.4 water" };
const quote = { text: "Rain runs down to the sea in rivers.", location: { file: "water.pdf", page: 4 } };

async function send(app: TestApp, command: unknown): Promise<void> {
  expect((await sendCommand(app, id, command)).status).toBe(200);
  await app.whenIdle(id);
}

const lessonReply = {
  title: "Why water rises",
  whyItMatters: "Your class needs to see how water moves.",
  sections: [
    {
      heading: "The sun warms the sea",
      text: "Warm water turns into vapour.",
      sources: [{ file: "water.pdf", page: 1 }],
    },
  ],
  example: { text: "A sunny day at the sea.", source: { file: "water.pdf", page: 1 } },
  recap: ["The sun warms water.", "Vapour rises."],
  buildsOnIdeaIds: [],
  referenceEntries: [{ label: "Evaporation", text: "Sun warms water, vapour rises." }],
  quiz: [0, 1].map((n) => ({
    question: `Question ${n + 1}?`,
    kind: "single",
    choices: ["Heat from the sun", "Wind across the waves", "Cold air from above"],
    correctIndexes: [0],
    explanation: "The sun's heat does it.",
  })),
};

// A Session written in English: the Briefing, Grill's Round 1, and Learn's first Lesson.
async function studiedInEnglish(app: TestApp): Promise<void> {
  app.setReply("brief", () => ({
    summary: "Water moves between sea, sky and land.",
    ideas: ["Evaporation", "Rain", "Rivers", "Ice", "Clouds"].map((title, index) => ({
      title,
      description: `What ${title} is.`,
      sources: [{ file: "water.pdf", page: index + 1 }],
    })),
    glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
  }));
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number} of round 1?` })),
  }));
  app.setReply("grade", (request) => ({
    verdicts: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, verdict: "partial" })),
    feedback: "Half right.",
    quote,
  }));
  app.setReply("summarize", (request) => ({
    overview: "You know the sun's part.",
    takeaways: request.context.ideas.map(({ id: ideaId, title }) => ({ ideaId, takeaway: `Remember ${title}.` })),
  }));
  app.setReply("lesson", () => lessonReply);
  await postSession(app, { name: id, directions: "For a geography exam.", files: [water] });
  await app.whenIdle(id);
  await send(app, { type: "acceptBriefing" });
  await send(app, { type: "learnStart" });
  await send(app, { type: "learnAcceptBriefing" });
}

const lessonInChinese = {
  content: {
    title: "[中文] 水为什么上升",
    whyItMatters: "[中文] 你的课需要看到水如何流动。",
    sections: [{ heading: "[中文] 太阳温暖海洋", text: "[中文] 温暖的水变成水汽。" }],
    example: { text: "[中文] 海边的晴天。" },
    recap: ["[中文] 太阳温暖水。", "[中文] 水汽上升。"],
    referenceEntries: [{ label: "[中文] 蒸发", text: "[中文] 太阳温暖水，水汽上升。" }],
  },
  quiz: [0, 1].map((n) => ({
    question: `[中文] 问题 ${n + 1}？`,
    choices: ["[中文] 太阳的热", "[中文] 海浪上的风", "[中文] 上方的冷空气"],
    explanation: "[中文] 是太阳的热。",
  })),
};

const roundInChinese = (round: Round): Round =>
  withTranslation(round, "zh", {
    questions: round.questions.map(({ id: questionId, hints }) => ({
      id: questionId,
      text: `[中文] 第 ${questionId} 题？`,
      hints: hints.map((hint) => `[中文] ${hint}`),
    })),
  });

// Lesson 1 and the Briefing summary with hand-made Chinese Translations.
async function translateByHand(app: TestApp): Promise<void> {
  await app.changeRecords(id, ({ session, grill, learn }) => ({
    session: { ...session, briefing: withTranslation(session.briefing!, "zh", { summary: "[中文] 水在流动。" }) },
    grill,
    learn: learn && {
      ...learn,
      lessons: learn.lessons.map((lesson: Lesson) => withTranslation(lesson, "zh", lessonInChinese)),
    },
  }));
}

function folderFile(app: TestApp, path: string): string {
  return readFileSync(join(app.folders.sessionsFolder, id, path), "utf8");
}

// Opens the Session page as the web app does, on its events stream.
async function openSession(app: TestApp): Promise<void> {
  const events = readEvents(await app.request(`/api/sessions/${encodeURIComponent(id)}/events`));
  await events.next();
  await events.close();
  await app.whenIdle(id);
}

describe("the view", () => {
  it("offers nothing in the Language everything was written in, and counts the pieces missing in the other", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    expect((await readView(harness, id)).translation).toBeNull();

    await setLanguage(harness, "zh");

    // The Briefing, Lesson 1 and Round 1: about 75 seconds.
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 3, minutes: 2 });
  });

  it("shows each piece's Translation into the current Language, and the originals in the other", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await send(harness, { type: "answerQuiz", lessonNumber: 1, questionIndex: 0, chosenIndexes: [1] });
    await translateByHand(harness);
    await setLanguage(harness, "zh");

    const view = await readView(harness, id);
    expect(view.session.briefing).toEqual({ summary: "[中文] 水在流动。" });
    const [lesson] = view.learn.lessons;
    expect(lesson.content.title).toBe("[中文] 水为什么上升");
    expect(lesson.content.sections[0].sources).toEqual([{ file: "water.pdf", page: 1 }]);
    expect(lesson.quiz[0].question).toBe("[中文] 问题 1？");
    expect(lesson.quiz[0].chosenIndexes).toEqual([1]);
    const saved = JSON.parse(folderFile(harness, "learn/learn.json")).lessons[0];
    expect(lesson.quiz.map(({ correctIndexes }: { correctIndexes: number[] }) => correctIndexes)).toEqual(
      saved.quiz.map(({ correctIndexes }: { correctIndexes: number[] }) => correctIndexes),
    );
    expect(JSON.stringify(view)).not.toMatch(/writtenIn|translations/);
    // Round 1 and the Key ideas and glossary have none yet.
    expect(view.session.ideas[0].title).toBe("Evaporation");
    expect(view.translation).toEqual({ missingPieces: 2, minutes: 1 });

    await setLanguage(harness, "en");
    const english = await readView(harness, id);
    expect(english.session.briefing.summary).toBe("Water moves between sea, sky and land.");
    expect(english.learn.lessons[0].content.title).toBe("Why water rises");
    expect(english.translation).toBeNull();
  });

  it("knows what new Claude writing was written in: nothing to offer in its Language, all of it in the other", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");
    await studiedInEnglish(harness);
    await send(harness, { type: "sideQuestion", question: "What is rain?" });
    await send(harness, { type: "learnSideQuestion", question: "Why salt?" });
    await send(harness, { type: "writeSummary" });

    const session = JSON.parse(folderFile(harness, "session.json"));
    expect(session.briefing.writtenIn).toBe("zh");
    expect(new Set(session.ideas.map(({ writtenIn }: { writtenIn: string }) => writtenIn))).toEqual(new Set(["zh"]));
    expect(session.glossary[0].writtenIn).toBe("zh");
    const grill = JSON.parse(folderFile(harness, "grill/grill.json"));
    expect([grill.rounds[0].writtenIn, grill.sideQuestions[0].writtenIn, grill.summary.writtenIn]).toEqual([
      "zh",
      "zh",
      "zh",
    ]);
    const learn = JSON.parse(folderFile(harness, "learn/learn.json"));
    expect([learn.lessons[0].writtenIn, learn.sideQuestions[0].writtenIn]).toEqual(["zh", "zh"]);
    // Fake text in English, recorded as Chinese: the record wins over detection.
    expect((await readView(harness, id)).translation).toBeNull();

    await setLanguage(harness, "en");
    // The Briefing, Lesson 1, Learn's Ask Claude, Round 1, Grill's Ask Claude and the Summary.
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 6, minutes: 3 });
  });

  it("judges records written before Translations by their text", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await harness.changeRecords(id, ({ session, grill, learn }) => {
      const { writtenIn: _writtenIn, ...lesson } = learn!.lessons[0]!;
      return {
        session,
        grill,
        learn: { ...learn!, lessons: [{ ...lesson, content: { ...lesson.content, title: "水为什么上升" } }] },
      };
    });

    await setLanguage(harness, "zh");

    // Lesson 1 has a Han character: it counts as Chinese.
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 2, minutes: 1 });
  });
});

describe("prompts", () => {
  it("give Claude the Question as the learner saw it, while the Answer is saved to the original", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session,
      grill: { ...grill!, rounds: grill!.rounds.map(roundInChinese) },
      learn,
    }));
    await setLanguage(harness, "zh");

    await send(harness, { type: "answer", questionId: "r1q1", answer: "The sun." });

    const [grading] = harness.runner.requestsFor("grade");
    expect(grading?.prompt).toContain("[中文] 第 r1q1 题？");
    expect(grading?.context.question).toBe("[中文] 第 r1q1 题？");
    // The feedback, written in Chinese, went on the Round's Chinese version, which is now its original (ticket 05); the
    // English one is kept as its Translation.
    const [round] = JSON.parse(folderFile(harness, "grill/grill.json")).rounds;
    expect(round.questions[0]).toMatchObject({
      text: "[中文] 第 r1q1 题？",
      answer: "The sun.",
      feedback: "Half right.",
    });
    expect(round.translations.en.questions[0].text).toBe("Question 1 of round 1?");
  });

  it("name the Lessons done so far, and the Key ideas, as the learner sees them", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await translateByHand(harness);
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session: {
        ...session,
        ideas: session.ideas.map((idea) =>
          withTranslation(idea, "zh", { title: `[中文] ${idea.title}`, description: "[中文] 是什么。" }),
        ),
      },
      grill,
      learn,
    }));
    await setLanguage(harness, "zh");
    for (const questionIndex of [0, 1]) {
      await send(harness, { type: "answerQuiz", lessonNumber: 1, questionIndex, chosenIndexes: [0] });
    }

    await send(harness, { type: "openLesson" });

    const [, second] = harness.runner.requestsFor("lesson");
    expect(second?.prompt).toContain("Lessons done so far: i1 ([中文] 水为什么上升).");
    expect(second?.prompt).toContain("- i2: [中文] Rain. [中文] 是什么。");
    expect(second?.prompt).toContain("Teach i2: [中文] Rain. [中文] 是什么。");
    expect(JSON.parse(folderFile(harness, "session.json")).ideas[1].title).toBe("Rain");
  });
});

describe("saved files", () => {
  it("show a Lesson page in the current Language, and follow a switch when the Session is opened again", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await translateByHand(harness);
    const page = "learn/lessons/0001-why-water-rises.html";
    expect(folderFile(harness, page)).toContain("Why water rises");

    await setLanguage(harness, "zh");
    await openSession(harness);
    expect(folderFile(harness, page)).toContain("[中文] 水为什么上升");
    expect(folderFile(harness, page)).toContain('lang="zh-CN"');

    await setLanguage(harness, "en");
    await openSession(harness);
    expect(folderFile(harness, page)).toContain("Why water rises");
    expect(folderFile(harness, page)).not.toContain("[中文]");
  });

  it("show the Summary file in the current Language", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await send(harness, { type: "writeSummary" });
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session,
      grill: {
        ...grill!,
        rounds: grill!.rounds.map(roundInChinese),
        summary: withTranslation(grill!.summary!, "zh", {
          overview: "[中文] 你知道太阳的作用。",
          takeaways: grill!.summary!.takeaways.map(({ ideaId }) => ({ ideaId, takeaway: `[中文] 记住 ${ideaId}。` })),
        }),
      },
      learn,
    }));

    await setLanguage(harness, "zh");
    await openSession(harness);

    const summary = folderFile(harness, "grill/summary.md");
    expect(summary).toContain("[中文] 你知道太阳的作用。");
    expect(summary).toContain("[中文] 记住 i1。");
    expect(summary).toContain("[中文] 第 r1q1 题？");
  });
});

describe("translateSession", () => {
  it("is refused until translating is built", async () => {
    harness = await createTestApp();
    await studiedInEnglish(harness);
    await setLanguage(harness, "zh");

    const response = await sendCommand(harness, id, { type: "translateSession" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Translating isn't available yet." });
  });
});
