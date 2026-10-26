// Rewrites, later additions and the learner's own edits, with Translations in the records (ADR 0005).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Lesson, Round } from "../../shared/schemas";
import { withTranslation } from "../../shared/translations";
import { createTestApp, postSession, readView, sendCommand, setLanguage, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const id = "Water cycle";
const water = { name: "water.pdf", content: "%PDF-1.4 water" };

async function send(app: TestApp, command: unknown): Promise<void> {
  expect((await sendCommand(app, id, command)).status).toBe(200);
  await app.whenIdle(id);
}

function records(app: TestApp, path: string) {
  return JSON.parse(readFileSync(join(app.folders.sessionsFolder, id, path), "utf8"));
}

// Learn's first Lesson written in English, with a hand-made Chinese Translation.
async function lessonTranslated(app: TestApp): Promise<void> {
  await postSession(app, { name: id, directions: "For a geography exam.", files: [water], startWith: "learn" });
  await app.whenIdle(id);
  await send(app, { type: "learnAcceptBriefing" });
  await app.changeRecords(id, ({ session, grill, learn }) => ({
    session,
    grill,
    learn: learn && {
      ...learn,
      lessons: learn.lessons.map((lesson: Lesson) => withTranslation(lesson, "zh", lessonInChinese(lesson))),
    },
  }));
}

function lessonInChinese(lesson: Lesson) {
  const { content, quiz } = lesson;
  return {
    content: {
      title: `[中文] ${content.title}`,
      whyItMatters: `[中文] ${content.whyItMatters}`,
      sections: content.sections.map(({ heading, text }) => ({ heading: `[中文] ${heading}`, text: `[中文] ${text}` })),
      example: { text: `[中文] ${content.example.text}` },
      recap: content.recap.map((line) => `[中文] ${line}`),
      referenceEntries: content.referenceEntries.map(({ label, text }) => ({ label: `[中文] ${label}`, text })),
    },
    quiz: quiz.map(({ question, choices, explanation }) => ({
      question: `[中文] ${question}`,
      choices: choices.map((choice) => `[中文] ${choice}`),
      explanation: `[中文] ${explanation}`,
    })),
  };
}

const roundInChinese = (round: Round): Round =>
  withTranslation(round, "zh", {
    questions: round.questions.map(({ id: questionId, hints }) => ({
      id: questionId,
      text: `[中文] 第 ${questionId} 题？`,
      hints: hints.map((hint) => `[中文] ${hint}`),
    })),
  });

// Grill's Round 1 written in English, with a hand-made Chinese Translation when `translated`.
async function roundWritten(app: TestApp, { translated }: { translated: boolean }): Promise<void> {
  await postSession(app, { name: id, directions: "For a geography exam.", files: [water] });
  await app.whenIdle(id);
  await send(app, { type: "acceptBriefing" });
  if (!translated) return;
  await app.changeRecords(id, ({ session, grill, learn }) => ({
    session,
    grill: grill && { ...grill, rounds: grill.rounds.map(roundInChinese) },
    learn,
  }));
}

describe("text Claude adds later", () => {
  it("goes on the Round's version in the current Language: a Hint, then the feedback", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: true });
    await setLanguage(harness, "zh");
    harness.setReply("hint", () => ({ hint: "[中文] 想想太阳。" }));
    harness.setReply("grade", (request) => ({
      verdicts: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, verdict: "correct" })),
      feedback: "[中文] 对。",
    }));

    await send(harness, { type: "hint", questionId: "r1q1" });
    await send(harness, { type: "answer", questionId: "r1q1", answer: "The sun." });

    const question = (await readView(harness, id)).grill.rounds[0].questions[0];
    expect(question).toMatchObject({
      text: "[中文] 第 r1q1 题？",
      hints: ["[中文] 想想太阳。"],
      answer: "The sun.",
      feedback: "[中文] 对。",
    });
    // Whole in Chinese (only the Briefing is left), short of the Hint and feedback in English.
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 1, minutes: 1 });
    await setLanguage(harness, "en");
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 1, minutes: 1 });
    const english = (await readView(harness, id)).grill.rounds[0].questions[0];
    expect(english.text).toBe("In a sentence, what is one thing the documents say about “Placeholder idea 1”?");
    expect(english.hints).toEqual(["[中文] 想想太阳。"]);
  });

  it("goes on the version in the Language the call was made in, though the Language is switched while it runs", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: true });
    await setLanguage(harness, "zh");
    const app = harness;
    // Claude is still writing the Hint, in Chinese, when the learner switches to English.
    harness.setReply("hint", async () => {
      await setLanguage(app, "en");
      return { hint: "[中文] 想想太阳。" };
    });

    await send(harness, { type: "hint", questionId: "r1q1" });

    expect(harness.runner.requestsFor("hint")[0]?.language).toBe("zh");
    const round = records(harness, "grill/grill.json").rounds[0];
    expect(round.writtenIn).toBe("zh");
    expect(round.questions[0]).toMatchObject({ text: "[中文] 第 r1q1 题？", hints: ["[中文] 想想太阳。"] });
    expect(round.translations.en.questions[0].hints).toEqual([]);
  });

  it("goes on the original when the piece has no version in the current Language, which still counts it missing", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: false });
    await setLanguage(harness, "zh");
    harness.setReply("hint", () => ({ hint: "[中文] 想想太阳。" }));

    await send(harness, { type: "hint", questionId: "r1q1" });

    const round = records(harness, "grill/grill.json").rounds[0];
    expect(round.writtenIn).toBe("en");
    expect(round.questions[0].hints).toEqual(["[中文] 想想太阳。"]);
    // The Briefing and Round 1.
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 2, minutes: 1 });
  });

  it("goes on an Ask Claude answer's version in the current Language: its simpler version", async () => {
    harness = await createTestApp();
    await lessonTranslated(harness);
    harness.setReply("sideQuestion", () => ({ answer: "Warm air holds more vapour.", isHint: false }));
    await send(harness, { type: "learnSideQuestion", question: "Why does warm air matter?" });
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session,
      grill,
      learn: learn && {
        ...learn,
        sideQuestions: learn.sideQuestions.map((asked) => withTranslation(asked, "zh", { answer: "[中文] 暖空气。" })),
      },
    }));
    await setLanguage(harness, "zh");
    harness.setReply("simplify", (request) => ({ simpler: `[中文] 更简单：${request.context.text}` }));

    await send(harness, { type: "learnSimplify", target: { kind: "sideAnswer", sideQuestionIndex: 0 } });

    const [asked] = (await readView(harness, id)).learn.sideQuestions;
    expect(asked).toMatchObject({
      question: "Why does warm air matter?",
      answer: "[中文] 暖空气。",
      simpler: "[中文] 更简单：[中文] 暖空气。",
    });
    expect(records(harness, "learn/learn.json").sideQuestions[0].translations).toEqual({
      en: { answer: "Warm air holds more vapour." },
    });
  });

  it("goes on the Briefing's version in the current Language, and drops an older simpler version from the other", async () => {
    harness = await createTestApp();
    await lessonTranslated(harness);
    harness.setReply("simplify", () => ({ simpler: "Water moves around." }));
    await send(harness, { type: "learnSimplify", target: { kind: "briefing" } });
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session: {
        ...session,
        briefing: withTranslation(session.briefing!, "zh", { summary: "[中文] 简报。", simplerSummary: "[中文] 旧。" }),
      },
      grill,
      learn,
    }));
    await setLanguage(harness, "zh");
    harness.setReply("simplify", () => ({ simpler: "[中文] 水在流动。" }));

    await send(harness, { type: "learnSimplify", target: { kind: "briefing" } });

    expect((await readView(harness, id)).session.briefing).toEqual({
      summary: "[中文] 简报。",
      simplerSummary: "[中文] 水在流动。",
    });
    const { briefing } = records(harness, "session.json");
    expect(briefing.writtenIn).toBe("zh");
    expect(briefing.translations.en.simplerSummary).toBeUndefined();
    await setLanguage(harness, "en");
    expect((await readView(harness, id)).session.briefing.simplerSummary).toBe("[中文] 水在流动。");
  });
});

// The Briefing's Key ideas and glossary entry with hand-made Chinese Translations.
async function briefingTranslated(app: TestApp): Promise<void> {
  await app.changeRecords(id, ({ session, grill, learn }) => ({
    session: {
      ...session,
      ideas: session.ideas.map((idea) =>
        withTranslation(idea, "zh", { title: `[中文] ${idea.title}`, description: "[中文] 是什么。" }),
      ),
      glossary: session.glossary.map((term) =>
        withTranslation(term, "zh", { term: "占位符", definition: "[中文] 代替真东西的文字。" }),
      ),
    },
    grill,
    learn,
  }));
}

describe("a new glossary entry", () => {
  it("is left out when the glossary has the term in any version", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: false });
    await briefingTranslated(harness);
    await setLanguage(harness, "zh");
    harness.setReply("hint", () => ({
      hint: "[中文] 想想太阳。",
      newGlossaryTerms: [
        { term: "占位符", definition: "[中文] 又一个。" },
        { term: "水汽", definition: "[中文] 气态的水。" },
      ],
    }));

    await send(harness, { type: "hint", questionId: "r1q1" });

    const { glossary } = records(harness, "session.json");
    expect(glossary.map(({ term }: { term: string }) => term)).toEqual(["Placeholder", "水汽"]);
    expect(glossary[1].writtenIn).toBe("zh");
  });
});

describe("the learner's own edits", () => {
  it("find a glossary entry by its translated term, mark it as theirs and drop its Translations", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: false });
    await briefingTranslated(harness);
    await setLanguage(harness, "zh");

    await send(harness, {
      type: "editGlossaryTerm",
      term: "占位符",
      newTerm: "占位文字",
      definition: "我自己的话。",
    });

    const [term] = records(harness, "session.json").glossary;
    expect(term).toMatchObject({ term: "占位文字", definition: "我自己的话。", editedByYou: true });
    expect(term.translations).toBeUndefined();
    expect(term.source).toBeDefined();
    // Never translated: shown as written in either Language.
    await setLanguage(harness, "en");
    expect((await readView(harness, id)).session.glossary[0].term).toBe("占位文字");
  });

  it("leave a glossary entry saved unchanged as Claude's", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: false });
    await briefingTranslated(harness);
    await setLanguage(harness, "zh");

    await send(harness, {
      type: "editGlossaryTerm",
      term: "占位符",
      newTerm: "占位符",
      definition: "[中文] 代替真东西的文字。",
    });

    const [term] = records(harness, "session.json").glossary;
    expect(term).toMatchObject({ term: "Placeholder", translations: { zh: { term: "占位符" } } });
    expect(term.editedByYou).toBeUndefined();
  });

  it("delete a glossary entry by its translated term", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: false });
    await briefingTranslated(harness);
    await setLanguage(harness, "zh");

    await send(harness, { type: "deleteGlossaryTerm", term: "占位符" });

    expect(records(harness, "session.json").glossary).toEqual([]);
  });

  it("refuse a glossary term another entry has in any version", async () => {
    harness = await createTestApp();
    await roundWritten(harness, { translated: false });
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session: {
        ...session,
        glossary: [
          ...session.glossary,
          withTranslation({ term: "Vapour", definition: "Water as a gas." }, "zh", {
            term: "水汽",
            definition: "气。",
          }),
        ],
      },
      grill,
      learn,
    }));

    const response = await sendCommand(harness, id, {
      type: "editGlossaryTerm",
      term: "Placeholder",
      newTerm: "水汽",
      definition: "Mine.",
    });

    expect(response.status).toBe(409);
  });

  it("mark Key ideas reworded after translation as the learner's and leave the others as Claude wrote them", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: id, files: [water] });
    await harness.whenIdle(id);
    await briefingTranslated(harness);
    await setLanguage(harness, "zh");
    const shownIdeas = (await readView(harness, id)).session.ideas;

    await send(harness, {
      type: "updateBriefing",
      ideas: shownIdeas.map((idea: { id: string; title: string; description: string }, index: number) =>
        index === 1 ? { ...idea, title: "我的概念" } : idea,
      ),
    });

    const ideas = records(harness, "session.json").ideas;
    expect(ideas[0]).toMatchObject({
      title: "Placeholder idea 1",
      translations: { zh: { title: "[中文] Placeholder idea 1" } },
    });
    expect(ideas[0].rewordedByYou).toBeUndefined();
    expect(ideas[1]).toMatchObject({ title: "我的概念", description: "[中文] 是什么。", rewordedByYou: true });
    expect(ideas[1].translations).toBeUndefined();
    // Claude's idea reworded keeps the places it was found.
    expect(ideas[1].sources).toEqual([{ file: "water.pdf", page: 2 }]);
    // Reworded ideas are the learner's: nothing about them is offered for translation.
    await setLanguage(harness, "en");
    expect((await readView(harness, id)).session.ideas[1].title).toBe("我的概念");
  });

  it("mark a Key idea reworded in its own Language as the learner's", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: id, files: [water] });
    await harness.whenIdle(id);
    const shownIdeas = (await readView(harness, id)).session.ideas;

    await send(harness, {
      type: "updateBriefing",
      ideas: shownIdeas.map((idea: { id: string; title: string; description: string }, index: number) =>
        index === 0 ? { ...idea, description: "In my words." } : idea,
      ),
    });

    const ideas = records(harness, "session.json").ideas;
    expect(ideas[0]).toMatchObject({ description: "In my words.", rewordedByYou: true });
    expect(ideas[1].rewordedByYou).toBeUndefined();
  });
});

describe("a rewrite", () => {
  it("“Regenerate lesson” writes the Lesson in the current Language and drops its other version", async () => {
    harness = await createTestApp();
    await lessonTranslated(harness);
    await setLanguage(harness, "zh");

    await send(harness, { type: "regenerateLesson", lessonNumber: 1 });

    const [lesson] = records(harness, "learn/learn.json").lessons;
    expect(lesson.writtenIn).toBe("zh");
    expect(lesson.translations).toBeUndefined();
    // The old Translation is gone: the view shows the new Lesson. Only the Briefing is still to translate.
    expect((await readView(harness, id)).learn.lessons[0].content.title).not.toContain("[中文]");
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 1, minutes: 1 });
    // In English the new Lesson is the one piece missing.
    await setLanguage(harness, "en");
    expect((await readView(harness, id)).translation).toEqual({ missingPieces: 1, minutes: 1 });
  });

  it("“Add to this lesson” writes the Lesson in the current Language and drops its other version", async () => {
    harness = await createTestApp();
    await lessonTranslated(harness);
    await send(harness, { type: "learnSideQuestion", question: "Why does warm air matter?", lessonNumber: 1 });
    await setLanguage(harness, "zh");

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const [lesson] = records(harness, "learn/learn.json").lessons;
    expect(lesson).toMatchObject({ number: 1, writtenIn: "zh" });
    expect(lesson.translations).toBeUndefined();
  });

  it("“Summary so far” writes the Summary in the current Language and drops its other version", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: id, files: [water] });
    await harness.whenIdle(id);
    await send(harness, { type: "acceptBriefing" });
    await send(harness, { type: "writeSummary" });
    await harness.changeRecords(id, ({ session, grill, learn }) => ({
      session,
      grill: grill && {
        ...grill,
        summary: withTranslation(grill.summary!, "zh", {
          overview: "[中文] 总结。",
          takeaways: grill.summary!.takeaways.map(({ ideaId }) => ({ ideaId, takeaway: "[中文] 记住。" })),
        }),
      },
      learn,
    }));
    await setLanguage(harness, "zh");

    await send(harness, { type: "writeSummary" });

    const { summary } = records(harness, "grill/grill.json");
    expect(summary.writtenIn).toBe("zh");
    expect(summary.translations).toBeUndefined();
    expect((await readView(harness, id)).grill.summary.overview).not.toContain("[中文]");
  });
});
