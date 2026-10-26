// The Translations modules: versions and the overlay, the Pieces, and the additions rule.
import { describe, expect, it } from "vitest";
import { idea, term } from "../server/api/translationTestSupport";
import type { GrillProgress, LearnProgress, Lesson, Round, Session, Visual } from "./schemas";
import { withAdditionIn } from "./translationAdditions";
import { missingPieces, translationMinutes, translationOffer } from "./translationPieces";
import {
  hasVersionIn,
  languageOf,
  overlayRecords,
  shownIn,
  textOf,
  withTranslation,
  type SessionRecords,
} from "./translations";

const session: Session = {
  id: "Water cycle",
  title: "Water cycle",
  createdAt: "2026-10-25T10:00:00.000Z",
  updatedAt: "2026-10-25T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "For a geography exam.",
  files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
  briefing: { summary: "Water moves between sea, sky and land.", writtenIn: "en" },
  ideas: [idea(1, { writtenIn: "en" }), idea(2, { writtenIn: "en" })],
  glossary: [term("Vapour", { writtenIn: "en" })],
  notes: [{ id: "n1", text: "Use British spelling.", createdAt: "2026-10-25T10:00:00.000Z" }],
};

const lesson = (number: number, extra: Partial<Lesson> = {}): Lesson => ({
  number,
  kind: "idea",
  ideaIds: [`i${number}`],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: `000${number}-lesson.html`,
  content: {
    title: `Lesson ${number}`,
    whyItMatters: "Why it matters.",
    sections: [
      { heading: "First", text: "The first part.", sources: [{ file: "water.pdf", page: 1 }] },
      { heading: "Second", text: "The second part.", sources: [{ file: "water.pdf", page: 2 }] },
    ],
    example: { text: "An example.", source: { file: "water.pdf", page: 3 } },
    recap: ["Remember this."],
    buildsOnIdeaIds: [],
    referenceEntries: [{ label: "Rule", text: "The rule." }],
  },
  quiz: [0, 1].map((index) => ({
    question: `Question ${index + 1}?`,
    kind: "single" as const,
    choices: ["Yes", "No", "Maybe"],
    correctIndexes: [2],
    explanation: "Because.",
    chosenIndexes: [2],
  })),
  writtenIn: "en",
  ...extra,
});

const lessonInChinese = {
  content: {
    title: "[中文] 第一课",
    whyItMatters: "[中文] 为什么重要。",
    sections: [
      { heading: "[中文] 第一", text: "[中文] 第一部分。" },
      { heading: "[中文] 第二", text: "[中文] 第二部分。" },
    ],
    example: { text: "[中文] 一个例子。" },
    recap: ["[中文] 记住这个。"],
    referenceEntries: [{ label: "[中文] 规则", text: "[中文] 这条规则。" }],
  },
  quiz: [0, 1].map((index) => ({
    question: `[中文] 问题 ${index + 1}？`,
    choices: ["[中文] 是", "[中文] 否", "[中文] 也许"],
    explanation: "[中文] 因为。",
  })),
};

const round = (number: number, extra: Partial<Round> = {}): Round => ({
  number,
  kind: "normal",
  questions: [
    {
      id: `r${number}q1`,
      text: "Why does the sea rise?",
      ideaIds: ["i1"],
      level: 2,
      answer: "Because it rains.",
      hints: ["Think of the sun."],
      gaveUp: false,
      verdicts: [{ ideaId: "i1", verdict: "partial" }],
      feedback: "Half right.",
      quote: { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } },
    },
  ],
  writtenIn: "en",
  ...extra,
});

const grill = (extra: Partial<GrillProgress> = {}): GrillProgress => ({
  stage: "active",
  ideaProgress: [],
  rounds: [round(1)],
  sideQuestions: [{ question: "What is rain?", answer: "Water falling.", writtenIn: "en" }],
  summary: {
    overview: "You know the sun's part.",
    takeaways: [{ ideaId: "i1", takeaway: "Remember the sun." }],
    writtenIn: "en",
  },
  ...extra,
});

const learn = (extra: Partial<LearnProgress> = {}): LearnProgress => ({
  stage: "active",
  lessons: [lesson(1), lesson(2)],
  sideQuestions: [{ question: "Why salt?", answer: "Rivers carry it.", writtenIn: "en" }],
  ...extra,
});

const records = (extra: Partial<SessionRecords> = {}): SessionRecords => ({
  session,
  grill: grill(),
  learn: learn(),
  ...extra,
});

describe("the language of a record", () => {
  it("is the Language it was written in, when recorded", () => {
    expect(languageOf("lesson", lesson(1, { writtenIn: "zh" }))).toBe("zh");
  });

  it("is detected from its text when not recorded: Chinese with a Han character, else English", () => {
    const { writtenIn: _writtenIn, ...unrecorded } = lesson(1);
    expect(languageOf("lesson", unrecorded)).toBe("en");
    expect(languageOf("lesson", { ...unrecorded, content: { ...unrecorded.content, title: "水循环" } })).toBe("zh");
    expect(languageOf("sideQuestion", { question: "什么是雨？", answer: "Water falling." })).toBe("en");
  });
});

describe("hasVersionIn", () => {
  it("is true in the record's own Language, and in another once a whole Translation is kept", () => {
    expect(hasVersionIn("lesson", lesson(1), "en")).toBe(true);
    expect(hasVersionIn("lesson", lesson(1), "zh")).toBe(false);
    expect(hasVersionIn("lesson", withTranslation(lesson(1), "zh", lessonInChinese), "zh")).toBe(true);
  });

  it("is false while the Translation lacks a text the original has, such as a Hint added since", () => {
    const translated = withTranslation(round(1), "zh", {
      questions: [
        { id: "r1q1", text: "[中文] 海为什么会上涨？", hints: ["[中文] 想想太阳。"], feedback: "[中文] 对一半。" },
      ],
    });
    expect(hasVersionIn("round", translated, "zh")).toBe(true);
    const hinted = {
      ...translated,
      questions: translated.questions.map((question) => ({ ...question, hints: [...question.hints, "Look up."] })),
    };
    expect(hasVersionIn("round", hinted, "zh")).toBe(false);
  });
});

describe("the overlay", () => {
  it("shows each piece's text in the Language, keeping ids, sources, Quiz answers, Verdicts, quotes and Answers", () => {
    const translatedRound = withTranslation(round(1), "zh", {
      questions: [
        { id: "r1q1", text: "[中文] 海为什么会上涨？", hints: ["[中文] 想想太阳。"], feedback: "[中文] 对一半。" },
      ],
    });
    const shown = overlayRecords(
      records({
        grill: grill({ rounds: [translatedRound] }),
        learn: learn({ lessons: [withTranslation(lesson(1), "zh", lessonInChinese), lesson(2)] }),
      }),
      "zh",
    );

    const [first, second] = shown.learn?.lessons ?? [];
    expect(first?.content.title).toBe("[中文] 第一课");
    expect(first?.content.sections.map(({ heading, sources }) => [heading, sources[0]?.page])).toEqual([
      ["[中文] 第一", 1],
      ["[中文] 第二", 2],
    ]);
    expect(first?.content.example).toEqual({ text: "[中文] 一个例子。", source: { file: "water.pdf", page: 3 } });
    expect(first?.quiz[0]).toEqual({
      question: "[中文] 问题 1？",
      kind: "single",
      choices: ["[中文] 是", "[中文] 否", "[中文] 也许"],
      correctIndexes: [2],
      explanation: "[中文] 因为。",
      chosenIndexes: [2],
    });
    // No version in Chinese: the original.
    expect(second?.content.title).toBe("Lesson 2");

    expect(shown.grill?.rounds[0]?.questions[0]).toEqual({
      id: "r1q1",
      text: "[中文] 海为什么会上涨？",
      ideaIds: ["i1"],
      level: 2,
      answer: "Because it rains.",
      hints: ["[中文] 想想太阳。"],
      gaveUp: false,
      verdicts: [{ ideaId: "i1", verdict: "partial" }],
      feedback: "[中文] 对一半。",
      quote: { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } },
    });
    expect(shown.session.directions).toBe("For a geography exam.");
    expect(shown.session.notes).toEqual(session.notes);
  });

  it("drops the bookkeeping: no writtenIn or translations anywhere", () => {
    const shown = overlayRecords(
      records({ learn: learn({ lessons: [withTranslation(lesson(1), "zh", lessonInChinese)] }) }),
      "zh",
    );
    expect(JSON.stringify(shown)).not.toMatch(/writtenIn|translations/);
  });

  it("shows the Briefing's summary, Claude's Key ideas and glossary entries translated, never the learner's own", () => {
    const translated: Session = {
      ...session,
      briefing: withTranslation(session.briefing!, "zh", { summary: "[中文] 水在海、天和陆地之间流动。" }),
      ideas: [
        withTranslation(idea(1, { writtenIn: "en" }), "zh", { title: "[中文] 概念 1", description: "[中文] 是什么。" }),
        { ...withTranslation(idea(2), "zh", { title: "[中文] 旧", description: "[中文] 旧。" }), rewordedByYou: true },
        idea(3, { addedByYou: true, sources: [] }),
      ],
      glossary: [
        withTranslation(term("Vapour"), "zh", { term: "水汽", definition: "[中文] 气态的水。" }),
        { ...withTranslation(term("Rain"), "zh", { term: "雨", definition: "[中文] 旧。" }), editedByYou: true },
      ],
    };
    const shown = overlayRecords(records({ session: translated }), "zh").session;
    expect(shown.briefing).toEqual({ summary: "[中文] 水在海、天和陆地之间流动。" });
    expect(shown.ideas.map(({ title }) => title)).toEqual(["[中文] 概念 1", "Idea 2", "Idea 3"]);
    expect(shown.glossary.map(({ term }) => term)).toEqual(["水汽", "Rain"]);
    expect(shown.glossary[0]?.source).toEqual({ file: "water.pdf", page: 1 });
  });

  it("takes each text the Translation lacks from the original", () => {
    const translated = withTranslation(round(1), "zh", {
      questions: [{ id: "r1q1", text: "[中文] 海为什么会上涨？", hints: ["[中文] 想想太阳。"] }],
    });
    const shown = overlayRecords(records({ grill: grill({ rounds: [translated] }) }), "zh");
    expect(shown.grill?.rounds[0]?.questions[0]?.feedback).toBe("Half right.");
  });

  it("shows the original in its own Language, translated or not", () => {
    const translated = withTranslation(lesson(1), "zh", lessonInChinese);
    const shown = overlayRecords(records({ learn: learn({ lessons: [translated] }) }), "en");
    expect(shown.learn?.lessons[0]?.content.title).toBe("Lesson 1");
  });
});

describe("a Lesson's Visuals", () => {
  const sources = [{ file: "water.pdf", page: 2 }];
  const table: Visual = {
    kind: "table",
    summary: "The sea holds most of the water.",
    sources,
    columns: ["Store", "Share"],
    rows: [["Sea", "97%"]],
  };
  const chart: Visual = {
    kind: "chart",
    chartKind: "bar",
    summary: "More rain falls in winter.",
    sources,
    workedOutFrom: "Monthly totals added up.",
    xLabel: "Season",
    yLabel: "Rain (mm)",
    xValues: ["Summer", 2026],
    series: [{ name: "Rain", values: [40, 120] }],
  };
  const diagram: Visual = {
    kind: "diagram",
    summary: "Water goes round.",
    sources,
    steps: [{ label: "Evaporation", note: "The sun heats it." }, { label: "Rain" }],
    loops: true,
  };
  const withVisuals = lesson(1, {
    content: {
      ...lesson(1).content,
      sections: [
        { ...lesson(1).content.sections[0]!, visual: table },
        { ...lesson(1).content.sections[1]!, visual: diagram },
      ],
      example: { ...lesson(1).content.example, visual: chart },
    },
  });
  const visualsInChinese = {
    ...lessonInChinese,
    content: {
      ...lessonInChinese.content,
      sections: [
        {
          ...lessonInChinese.content.sections[0]!,
          visual: { summary: "海洋存水最多。", columns: ["储存", "占比"], rows: [["海洋", "97%"]] },
        },
        {
          ...lessonInChinese.content.sections[1]!,
          visual: { summary: "水循环。", steps: [{ label: "蒸发", note: "太阳加热。" }, { label: "降雨" }] },
        },
      ],
      example: {
        ...lessonInChinese.content.example,
        visual: {
          summary: "冬季降雨更多。",
          workedOutFrom: "月度总量相加。",
          xLabel: "季节",
          yLabel: "降雨（毫米）",
          xValues: ["夏季", 2026],
          series: [{ name: "降雨" }],
        },
      },
    },
  };

  it("are translated by their words: summary, labels, cells, steps, notes and how they were worked out", () => {
    const text = textOf("lesson", withVisuals);
    expect(text.content.sections.map(({ visual }) => visual)).toEqual([
      { summary: "The sea holds most of the water.", columns: ["Store", "Share"], rows: [["Sea", "97%"]] },
      { summary: "Water goes round.", steps: [{ label: "Evaporation", note: "The sun heats it." }, { label: "Rain" }] },
    ]);
    expect(text.content.example.visual).toEqual({
      summary: "More rain falls in winter.",
      workedOutFrom: "Monthly totals added up.",
      xLabel: "Season",
      yLabel: "Rain (mm)",
      xValues: ["Summer", 2026],
      series: [{ name: "Rain" }],
    });
  });

  it("are shown in the Language with their kind, sources and numbers as they were", () => {
    const shown = shownIn("lesson", withTranslation(withVisuals, "zh", visualsInChinese), "zh");
    expect(shown.content.sections[0]?.visual).toEqual({
      ...table,
      summary: "海洋存水最多。",
      columns: ["储存", "占比"],
      rows: [["海洋", "97%"]],
    });
    expect(shown.content.sections[1]?.visual).toEqual({
      ...diagram,
      summary: "水循环。",
      steps: [{ label: "蒸发", note: "太阳加热。" }, { label: "降雨" }],
    });
    expect(shown.content.example.visual).toEqual({
      ...chart,
      summary: "冬季降雨更多。",
      workedOutFrom: "月度总量相加。",
      xLabel: "季节",
      yLabel: "降雨（毫米）",
      xValues: ["夏季", 2026],
      series: [{ name: "降雨", values: [40, 120] }],
    });
  });

  it("leave a Lesson missing in the Language until its Translation has their words", () => {
    expect(hasVersionIn("lesson", withTranslation(withVisuals, "zh", lessonInChinese), "zh")).toBe(false);
    expect(hasVersionIn("lesson", withTranslation(withVisuals, "zh", visualsInChinese), "zh")).toBe(true);
  });
});

describe("missingPieces", () => {
  it("lists every piece with no version in the Language, the Briefing first", () => {
    expect(missingPieces(records(), "zh")).toEqual([
      { kind: "briefing" },
      { kind: "lesson", lessonNumber: 1 },
      { kind: "lesson", lessonNumber: 2 },
      { kind: "sideQuestions", mode: "learn" },
      { kind: "round", roundNumber: 1 },
      { kind: "sideQuestions", mode: "grill" },
      { kind: "summary" },
    ]);
    expect(missingPieces(records(), "en")).toEqual([]);
  });

  it("judges each piece by its own language in a Session that mixes them", () => {
    const mixed = records({
      learn: learn({ lessons: [lesson(1), lesson(2, { writtenIn: "zh" })], sideQuestions: [] }),
      grill: null,
    });
    expect(missingPieces(mixed, "zh")).toEqual([{ kind: "briefing" }, { kind: "lesson", lessonNumber: 1 }]);
    expect(missingPieces(mixed, "en")).toEqual([{ kind: "lesson", lessonNumber: 2 }]);
  });

  it("counts the Briefing as missing while any of its summary, Claude's Key ideas or glossary entries is", () => {
    const translated: Session = {
      ...session,
      briefing: withTranslation(session.briefing!, "zh", { summary: "[中文] 水。" }),
      ideas: session.ideas.map((each) =>
        withTranslation(each, "zh", { title: `[中文] ${each.title}`, description: "[中文] 是什么。" }),
      ),
      glossary: [withTranslation(term("Vapour"), "zh", { term: "水汽", definition: "[中文] 气态的水。" })],
    };
    const only = (changed: Session) => records({ session: changed, grill: null, learn: null });
    expect(missingPieces(only(translated), "zh")).toEqual([]);
    // A glossary entry Claude added since.
    expect(missingPieces(only({ ...translated, glossary: [...translated.glossary, term("Tide")] }), "zh")).toEqual([
      { kind: "briefing" },
    ]);
  });

  it("never counts the learner's own words: ideas added or reworded, glossary entries edited, questions asked", () => {
    const learnerOwned = records({
      session: {
        ...session,
        briefing: { summary: "水在流动。", writtenIn: "zh" },
        ideas: [idea(1, { addedByYou: true }), idea(2, { rewordedByYou: true })],
        glossary: [term("Vapour", { editedByYou: true })],
      },
      grill: null,
      learn: learn({ lessons: [], sideQuestions: [{ question: "Why salt?", answer: "河流带来的。" }] }),
    });
    expect(missingPieces(learnerOwned, "zh")).toEqual([]);
  });

  it("lists nothing before the Briefing is written", () => {
    expect(
      missingPieces(
        records({ session: { ...session, briefing: undefined, ideas: [], glossary: [] }, grill: null, learn: null }),
        "zh",
      ),
    ).toEqual([]);
  });
});

describe("text Claude adds later", () => {
  const roundInChinese = {
    questions: [
      { id: "r1q1", text: "[中文] 海为什么会上涨？", hints: ["[中文] 想想太阳。"], feedback: "[中文] 对一半。" },
    ],
  };
  const hinted = (unit: Round, hint: string): Round => ({
    ...unit,
    questions: unit.questions.map((question) => ({ ...question, hints: [...question.hints, hint] })),
  });

  it("goes on the Translation into the Language when there is one, which becomes the original", () => {
    const before = withTranslation(round(1), "zh", roundInChinese);

    const after = withAdditionIn("round", before, hinted(before, "[中文] 想想雨。"), "zh");

    expect(after.writtenIn).toBe("zh");
    expect(after.questions[0]).toEqual({
      ...round(1).questions[0],
      text: "[中文] 海为什么会上涨？",
      hints: ["[中文] 想想太阳。", "[中文] 想想雨。"],
      feedback: "[中文] 对一半。",
    });
    // The old original is the English version, which lacks the Hint: missing in English, whole in Chinese.
    expect(after.translations).toEqual({
      en: {
        questions: [
          { id: "r1q1", text: "Why does the sea rise?", hints: ["Think of the sun."], feedback: "Half right." },
        ],
      },
    });
    expect(hasVersionIn("round", after, "zh")).toBe(true);
    expect(hasVersionIn("round", after, "en")).toBe(false);
    expect(shownIn("round", after, "en").questions[0]?.hints).toEqual(["Think of the sun.", "[中文] 想想雨。"]);
  });

  it("goes on the original when it is in the Language, and a replaced text drops from the other version", () => {
    const before = withTranslation(
      { question: "What is rain?", answer: "Water falling.", simpler: "Drops.", writtenIn: "en" as const },
      "zh",
      { answer: "[中文] 落下的水。", simpler: "[中文] 水滴。" },
    );

    const after = withAdditionIn("sideQuestion", before, { ...before, simpler: "Water drops." }, "en");

    expect(after).toMatchObject({ answer: "Water falling.", simpler: "Water drops.", writtenIn: "en" });
    expect(after.translations).toEqual({ zh: { answer: "[中文] 落下的水。" } });
    expect(hasVersionIn("sideQuestion", after, "zh")).toBe(false);
  });

  it("goes on the original when there is no version in the Language, which keeps the original's language", () => {
    const { writtenIn: _writtenIn, ...unrecorded } = round(1);

    const after = withAdditionIn("round", unrecorded, hinted(unrecorded, "[中文] 想想雨。"), "zh");

    expect(after.questions[0]?.hints).toEqual(["Think of the sun.", "[中文] 想想雨。"]);
    // Detection would now find a Han character: the record keeps the English it was judged to be in.
    expect(after.writtenIn).toBe("en");
    expect(hasVersionIn("round", after, "zh")).toBe(false);
  });

  it("leaves a unit whose text is unchanged as it is", () => {
    const before = withTranslation(round(1), "zh", roundInChinese);
    const after = { ...before, questions: before.questions.map((question) => ({ ...question, gaveUp: true })) };
    expect(withAdditionIn("round", before, after, "zh")).toEqual(after);
  });
});

describe("the estimate", () => {
  it("is about 25 seconds a piece, rounded up to whole minutes", () => {
    expect(translationMinutes(1)).toBe(1);
    expect(translationMinutes(12)).toBe(5);
    expect(translationMinutes(14)).toBe(6);
  });

  it("is offered with the count, or not at all when nothing is missing", () => {
    expect(translationOffer(records(), "zh")).toEqual({ missingPieces: 7, minutes: 3 });
    expect(translationOffer(records(), "en")).toBeNull();
  });
});
