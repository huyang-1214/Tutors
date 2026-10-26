import { describe, expect, it } from "vitest";
import type { GlossaryTerm, GrillProgress, KeyIdea, LearnProgress, Lesson, Session } from "../../shared/schemas";
import { missingPieces, withTranslation, type SessionRecords } from "../../shared/translations";
import { fakeClaudeScript } from "./fakeClaudeScript";
import { chineseInstruction, translationInstructions } from "./instructions";
import type { StepRequest } from "./runner";
import { createScriptedRunner, type ClaudeScript } from "./scriptedRunner";
import { ClaudeReplyError } from "./stepCaller";
import { createTranslator } from "./translator";

const idea = (n: number, extra: Partial<KeyIdea> = {}): KeyIdea => ({
  id: `i${n}`,
  title: `Idea ${n}`,
  description: `What idea ${n} is.`,
  sources: [{ file: "money.pdf", page: n }],
  writtenIn: "en",
  ...extra,
});

const term = (name: string, extra: Partial<GlossaryTerm> = {}): GlossaryTerm => ({
  term: name,
  definition: `What ${name} means.`,
  source: { file: "money.pdf", page: 1 },
  writtenIn: "en",
  ...extra,
});

const session: Session = {
  id: "Money",
  title: "Money",
  createdAt: "2026-10-25T10:00:00.000Z",
  updatedAt: "2026-10-25T10:00:00.000Z",
  model: "claude-sonnet-5-5",
  directions: "For my savings plan.",
  files: [{ name: "money.pdf", type: "pdf", path: "docs/money.pdf", sha256: "a".repeat(64) }],
  briefing: { summary: "Money grows when interest is added to it.", writtenIn: "en" },
  ideas: [idea(1), idea(2, { addedByYou: true })],
  glossary: [term("Interest"), term("Principal", { editedByYou: true })],
  notes: [],
};

const lesson: Lesson = {
  number: 1,
  kind: "idea",
  ideaIds: ["i1"],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: "0001-interest.html",
  content: {
    title: "Compound interest",
    whyItMatters: "It decides how fast your savings grow.",
    sections: [
      {
        heading: "What it is",
        text: "The page says “interest is paid on the interest already earned”.",
        sources: [{ file: "money.pdf", page: 1 }],
      },
      {
        heading: "The formula",
        text: "After $n$ years: $$A = P(1 + r)^n$$",
        sources: [{ file: "money.pdf", page: 2 }],
      },
    ],
    example: { text: "100 at 10% is 121 after two years.", source: { file: "money.pdf", page: 2 } },
    recap: ["Interest earns interest.", "Time matters most."],
    buildsOnIdeaIds: [],
    referenceEntries: [{ label: "Formula", text: "$A = P(1 + r)^n$" }],
  },
  quiz: [
    {
      question: "Which grows faster?",
      kind: "single",
      choices: ["Simple interest", "Compound interest", "Neither of them"],
      correctIndexes: [1],
      explanation: "Compound interest earns on its interest.",
      chosenIndexes: [0],
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Time helps", "Rate helps", "Nothing helps"],
      correctIndexes: [0, 1],
      explanation: "Both time and rate help.",
    },
  ],
  writtenIn: "en",
};

const learn: LearnProgress = { stage: "active", lessons: [lesson], sideQuestions: [] };

const records: SessionRecords = { session, grill: null, learn };

// The scripted runner with fake Claude's replies, or the given script's.
function translatorWith(script: ClaudeScript = fakeClaudeScript) {
  const runner = createScriptedRunner(script);
  return { runner, translator: createTranslator(runner) };
}

const requestsOf = (runner: ReturnType<typeof translatorWith>["runner"]): StepRequest<"translate">[] =>
  runner.requestsFor("translate");

describe("the translate step", () => {
  it("translates the Briefing's summary, Claude's Key ideas and glossary in one call, leaving the learner's own", async () => {
    const { runner, translator } = translatorWith();

    const translated = await translator.translatePiece({
      records,
      piece: { kind: "briefing" },
      target: "zh",
      sessionFolder: "C:\\sessions\\Money",
    });

    expect(requestsOf(runner)).toHaveLength(1);
    expect(translated.session.briefing?.translations?.zh).toEqual({
      summary: "[中文] Money grows when interest is added to it.",
    });
    expect(translated.session.ideas[0]?.translations?.zh).toEqual({
      title: "[中文] Idea 1",
      description: "[中文] What idea 1 is.",
    });
    expect(translated.session.ideas[1]).toEqual(session.ideas[1]);
    expect(translated.session.glossary[0]?.translations?.zh).toEqual({
      term: "[中文] Interest",
      definition: "[中文] What Interest means.",
    });
    expect(translated.session.glossary[1]).toEqual(session.glossary[1]);
    expect(missingPieces(translated, "zh")).toEqual([{ kind: "lesson", lessonNumber: 1 }]);
  });

  it("runs outside both Modes' conversations, on the Session's model, in the target Language", async () => {
    const { runner, translator } = translatorWith();

    await translator.translatePiece({ records, piece: { kind: "briefing" }, target: "zh", sessionFolder: "C:\\s" });

    const [request] = requestsOf(runner);
    expect(request).toMatchObject({ mode: null, model: "claude-sonnet-5-5", language: "zh", sessionFolder: "C:\\s" });
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.instructions).toBe(`${translationInstructions}\n\n${chineseInstruction}`);
  });

  it("asks for a Lesson with the target Language, the Directions, the translated glossary and the Lesson's text as JSON", async () => {
    const { runner, translator } = translatorWith();
    const withGlossary: SessionRecords = {
      ...records,
      session: {
        ...session,
        glossary: [
          withTranslation(term("Interest"), "zh", { term: "利息", definition: "借钱的代价。" }),
          term("Rate"),
          term("复利", { writtenIn: "zh" }),
        ],
      },
    };

    await translator.translatePiece({
      records: withGlossary,
      piece: { kind: "lesson", lessonNumber: 1 },
      target: "zh",
      sessionFolder: "C:\\s",
    });

    const prompt = requestsOf(runner)[0]?.prompt ?? "";
    expect(prompt).toContain("Step: translation of lesson 1 and its quiz into Simplified Chinese (简体中文).");
    expect(prompt).toContain("Directions from the learner: For my savings plan.");
    expect(prompt).toContain("Glossary so far, translated: Interest → 利息. Use these translations of its terms.");
    expect(prompt).toContain(
      "Keep these quotes from the documents exactly as they are, in their own language: “interest is paid on the interest already earned”.",
    );
    expect(prompt).toContain("Keep every maths expression ($…$, $$…$$) exactly as it is.");
    const json = JSON.parse(prompt.slice(prompt.indexOf("{")));
    expect(json.content.sections[1]).toEqual({ heading: "The formula", text: "After $n$ years: $$A = P(1 + r)^n$$" });
    expect(json.content.example).toEqual({ text: "100 at 10% is 121 after two years." });
    expect(json.quiz[0]).toEqual({
      question: "Which grows faster?",
      choices: ["Simple interest", "Compound interest", "Neither of them"],
      correctIndexes: [1],
      explanation: "Compound interest earns on its interest.",
    });
  });

  it("keeps the Lesson's Quiz answers, quotes and maths, translating only its text", async () => {
    const { translator } = translatorWith();

    const translated = await translator.translatePiece({
      records,
      piece: { kind: "lesson", lessonNumber: 1 },
      target: "zh",
      sessionFolder: "C:\\s",
    });

    const [saved] = translated.learn?.lessons ?? [];
    expect({ ...saved, translations: undefined }).toEqual({ ...lesson, translations: undefined });
    expect(saved?.translations?.zh?.content.sections[1]?.text).toBe("[中文] After $n$ years: $$A = P(1 + r)^n$$");
    expect(saved?.translations?.zh?.quiz[0]).toEqual({
      question: "[中文] Which grows faster?",
      choices: ["[中文] Simple interest", "[中文] Compound interest", "[中文] Neither of them"],
      explanation: "[中文] Compound interest earns on its interest.",
    });
  });

  it("translates a Round into English, leaving the learner's Answers and the quotes", async () => {
    const grill: GrillProgress = {
      stage: "active",
      ideaProgress: [],
      rounds: [
        {
          number: 2,
          kind: "normal",
          writtenIn: "zh",
          questions: [
            {
              id: "r2q1",
              text: "复利是什么？",
              ideaIds: ["i1"],
              level: 1,
              answer: "利上加利。",
              hints: ["想想利息。"],
              gaveUp: false,
              verdicts: [{ ideaId: "i1", verdict: "correct" }],
              feedback: "对。文件说“利息会再生利息”，也就是“复利”。",
              quote: { text: "利上加利", location: { file: "money.pdf", page: 1 } },
            },
            { id: "r2q2", text: "为什么时间重要？", ideaIds: ["i1"], level: 2, hints: [], gaveUp: false },
          ],
        },
      ],
      sideQuestions: [],
    };
    const { runner, translator } = translatorWith();

    const translated = await translator.translatePiece({
      records: { session, grill, learn: null },
      piece: { kind: "round", roundNumber: 2 },
      target: "en",
      sessionFolder: "C:\\s",
    });

    const prompt = requestsOf(runner)[0]?.prompt;
    expect(prompt).toContain("Step: translation of round 2's questions, hints and feedback into English.");
    // A Han character counts as a word: four or more in quotation marks are a quote, two are a term.
    expect(prompt).toContain(
      "Keep these quotes from the documents exactly as they are, in their own language: “利息会再生利息”.",
    );
    const [round] = translated.grill?.rounds ?? [];
    expect(round?.translations?.en).toEqual({
      questions: [
        {
          id: "r2q1",
          text: "[EN] 复利是什么？",
          hints: ["[EN] 想想利息。"],
          feedback: "[EN] 对。文件说“利息会再生利息”，也就是“复利”。",
        },
        { id: "r2q2", text: "[EN] 为什么时间重要？", hints: [] },
      ],
    });
    expect(round?.questions).toEqual(grill.rounds[0]?.questions);
  });

  it("retries once with the reason, sending the whole prompt again and resuming nothing", async () => {
    let calls = 0;
    const { runner, translator } = translatorWith((request) => {
      const reply = fakeClaudeScript(request) as { content: { sections: unknown[] } };
      if (++calls > 1) return reply;
      return { ...reply, content: { ...reply.content, sections: reply.content.sections.slice(0, 1) } };
    });

    const translated = await translator.translatePiece({
      records,
      piece: { kind: "lesson", lessonNumber: 1 },
      target: "zh",
      sessionFolder: "C:\\s",
    });

    const [first, retry] = requestsOf(runner);
    expect(retry?.prompt).toBe(
      `${first?.prompt}\n\nYour previous reply was rejected: content.sections has 1 item; the original has 2.\nReply again with valid JSON for this step.`,
    );
    expect(retry?.sdkSessionId).toBeUndefined();
    expect(translated.learn?.lessons[0]?.translations?.zh).toBeDefined();
  });

  it("fails the piece when the retry fails a check too", async () => {
    const { runner, translator } = translatorWith((request) => {
      const reply = fakeClaudeScript(request) as { content: { sections: { heading: string; text: string }[] } };
      const [first, second] = reply.content.sections;
      return { ...reply, content: { ...reply.content, sections: [first, { ...second, text: "公式被删掉了。" }] } };
    });

    await expect(
      translator.translatePiece({
        records,
        piece: { kind: "lesson", lessonNumber: 1 },
        target: "zh",
        sessionFolder: "C:\\s",
      }),
    ).rejects.toThrow(
      new ClaudeReplyError(
        "Claude's translate reply was invalid twice: content.sections[1].text must keep the maths $$A = P(1 + r)^n$$ exactly as it is.",
      ),
    );
    expect(requestsOf(runner)).toHaveLength(2);
  });

  it("sends only the units without a version in the target, and makes no call when the piece has none", async () => {
    const { runner, translator } = translatorWith();
    const partly: SessionRecords = {
      ...records,
      session: {
        ...session,
        briefing: withTranslation(session.briefing!, "zh", { summary: "钱会增长。" }),
        ideas: [withTranslation(idea(1), "zh", { title: "想法", description: "说明。" })],
        glossary: [term("Interest"), term("复利", { writtenIn: "zh" })],
      },
    };

    const translated = await translator.translatePiece({
      records: partly,
      piece: { kind: "briefing" },
      target: "zh",
      sessionFolder: "C:\\s",
    });
    const again = await translator.translatePiece({
      records: translated,
      piece: { kind: "briefing" },
      target: "zh",
      sessionFolder: "C:\\s",
    });

    expect(requestsOf(runner).map(({ context }) => context.text)).toEqual([
      { glossary: [{ term: "Interest", definition: "What Interest means." }] },
    ]);
    expect(again).toBe(translated);
  });
});
