import { describe, expect, it } from "vitest";
import { mathsProblem, visualNumbersProblem, quotesIn, quotesProblem, structureProblem } from "./translationChecks";

const lesson = {
  content: {
    title: "Compound interest",
    sections: [
      { heading: "What it is", text: "Interest on interest." },
      { heading: "Why it grows", text: "Each year adds to the base." },
    ],
  },
  quiz: [{ question: "Which grows faster?", choices: ["Compound", "Simple", "Neither"], correctIndexes: [0] }],
};

const round = {
  questions: [
    { id: "r1q1", text: "What is interest?", hints: ["Think of a loan."] },
    { id: "r1q2", text: "Why does it compound?", hints: [], feedback: "Close." },
  ],
};

describe("the structure check", () => {
  it("accepts a translation with every text translated and everything else as it was", () => {
    const translated = {
      content: {
        title: "复利",
        sections: [
          { heading: "它是什么", text: "利上加利。" },
          { heading: "为什么会增长", text: "每年都加到本金上。" },
        ],
      },
      quiz: [{ question: "哪个增长更快？", choices: ["复利", "单利", "都不是"], correctIndexes: [0] }],
    };

    expect(structureProblem(lesson, translated)).toBeNull();
    expect(structureProblem(round, round)).toBeNull();
  });

  it("rejects a section, Quiz question or choice too few or too many", () => {
    const oneSection = { ...lesson, content: { ...lesson.content, sections: lesson.content.sections.slice(0, 1) } };
    const fourChoices = { ...lesson, quiz: [{ ...lesson.quiz[0]!, choices: ["a", "b", "c", "d"] }] };
    const noQuiz = { ...lesson, quiz: [] };

    expect(structureProblem(lesson, oneSection)).toBe("content.sections has 1 item; the original has 2.");
    expect(structureProblem(lesson, fourChoices)).toBe("quiz[0].choices has 4 items; the original has 3.");
    expect(structureProblem(lesson, noQuiz)).toBe("quiz has 0 items; the original has 1.");
  });

  it("rejects a moved correct answer", () => {
    const moved = { ...lesson, quiz: [{ ...lesson.quiz[0]!, correctIndexes: [1] }] };

    expect(structureProblem(lesson, moved)).toBe("quiz[0].correctIndexes[0] must stay 0 (got 1).");
  });

  it("rejects Questions out of order or with a changed id, and a takeaway's idea changed", () => {
    const swapped = { questions: [round.questions[1]!, round.questions[0]!] };
    const summary = { overview: "Good.", takeaways: [{ ideaId: "i1", takeaway: "Remember it." }] };

    expect(structureProblem(round, swapped)).toBe("questions[0].id must stay r1q1 (got r1q2).");
    expect(structureProblem(summary, { ...summary, takeaways: [{ ideaId: "i2", takeaway: "记住。" }] })).toBe(
      "takeaways[0].ideaId must stay i1 (got i2).",
    );
  });

  it("rejects a text left out, a text that isn't text, and a field the original hasn't", () => {
    const noFeedback = { questions: [round.questions[0]!, { ...round.questions[1]!, feedback: undefined }] };
    const addedFeedback = { questions: [{ ...round.questions[0]!, feedback: "Added." }, round.questions[1]!] };
    const numberTitle = { ...lesson, content: { ...lesson.content, title: 3 } };

    expect(structureProblem(round, noFeedback)).toBe("questions[1].feedback is missing.");
    expect(structureProblem(round, addedFeedback)).toBe("questions[0].feedback isn't in the original: leave it out.");
    expect(structureProblem(lesson, numberTitle)).toBe("content.title must be text.");
  });
});

describe("the quotes check", () => {
  it("finds passages of four words or more in quotation marks, a Han character counting as a word", () => {
    expect(
      quotesIn(
        'It says “the sun heats the water” and "vapour rises as it cools", not “The right answer”. 文件说“太阳加热海洋和湖泊里的水”和「水汽上升」，而“复利”只是术语，“利滚利。”也是。',
      ),
    ).toEqual(["the sun heats the water", "vapour rises as it cools", "太阳加热海洋和湖泊里的水", "水汽上升"]);
  });

  it("accepts every quote kept word for word, in any quotation marks", () => {
    const original = { text: "The page says “the sun heats the water”." };

    expect(quotesProblem(original, { text: "该页写道：「the sun heats the water」。" })).toBeNull();
  });

  it("rejects a quote translated or reworded", () => {
    const original = { sections: [{ text: "The page says “the sun heats the water”." }] };

    expect(quotesProblem(original, { sections: [{ text: "该页写道：“太阳加热水”。" }] })).toBe(
      "sections[0].text must keep the quote “the sun heats the water” exactly as it is.",
    );
  });
});

describe("the maths check", () => {
  it("accepts every maths expression kept as it was, in any order", () => {
    const original = { text: "With $r$ the rate, $$A = P(1 + r)^n$$ gives the amount after $n$ years." };

    expect(mathsProblem(original, { text: "$n$ 年后的金额是 $$A = P(1 + r)^n$$，其中 $r$ 是利率。" })).toBeNull();
  });

  it("rejects maths changed, dropped or added", () => {
    const original = { recap: ["Growth is $A = P(1 + r)^n$.", "Costs $5 and $10."] };

    expect(mathsProblem(original, { recap: ["增长是 $A = P(1+r)^n$。", "花费 $5 和 $10。"] })).toBe(
      "recap[0] must keep the maths $A = P(1 + r)^n$ exactly as it is.",
    );
    expect(mathsProblem(original, { recap: ["增长。", "花费 $5 和 $10。"] })).toBe(
      "recap[0] must keep the maths $A = P(1 + r)^n$ exactly as it is.",
    );
    expect(mathsProblem(original, { recap: ["增长是 $A = P(1 + r)^n$。", "花费 $5$ 和 10。"] })).toBe(
      "recap[1] has maths the original hasn't: $5$.",
    );
  });
});

describe("the numbers check", () => {
  // A Lesson's text with a table in its first section and a chart in its Example, as the translator sends it.
  const withVisuals = {
    content: {
      sections: [
        {
          heading: "Two kinds of interest",
          text: "After 10 years the gap is clear.",
          visual: {
            summary: "Compound interest ends 128.89 pounds ahead after 10 years.",
            columns: ["Kind", "After 10 years"],
            rows: [
              ["Simple", "£1,500"],
              ["Compound", "£1,628.89"],
            ],
          },
        },
      ],
      example: {
        text: "£1,000 at 5%.",
        visual: {
          summary: "The balance grows faster each year.",
          workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
          xLabel: "Year",
          yLabel: "Balance (£)",
          xValues: ["Start", "Year 1", 2],
          series: [{ name: "Compound" }],
        },
      },
    },
  };

  const translatedWith = (
    row: string[],
    exampleVisual: Partial<(typeof withVisuals)["content"]["example"]["visual"]> = {},
    sectionText = "十年后差距很明显。",
  ) => ({
    content: {
      sections: [
        {
          heading: "两种利息",
          text: sectionText,
          visual: {
            summary: "10 年后复利多出 128.89 英镑。",
            columns: ["种类", "10 年后"],
            rows: [["单利", "£1,500"], row],
          },
        },
      ],
      example: {
        text: "1,000 英镑，利率 5%。",
        visual: {
          summary: "余额每年增长得更快。",
          workedOutFrom: "A = P(1 + r)^t，P = £1,000，r = 5%",
          xLabel: "年份",
          yLabel: "余额（£）",
          xValues: ["开始", "第 1 年", 2],
          series: [{ name: "复利" }],
          ...exampleVisual,
        },
      },
    },
  });

  it("accepts a Visual's words translated with every number kept, however its digits are grouped or written", () => {
    expect(visualNumbersProblem(withVisuals, translatedWith(["复利", "£1,628.89"]))).toBeNull();
    expect(visualNumbersProblem(withVisuals, translatedWith(["复利", "1628.890 英镑"]))).toBeNull();
    expect(visualNumbersProblem(withVisuals, translatedWith(["复利", "£１,６２８.８９"]))).toBeNull();
  });

  it("rejects a number in a Visual changed, dropped or added, naming where", () => {
    expect(visualNumbersProblem(withVisuals, translatedWith(["复利", "£1,629"]))).toBe(
      "content.sections[0].visual.rows[1][1] must keep the number 1628.89 exactly as it is.",
    );
    expect(
      visualNumbersProblem(withVisuals, translatedWith(["复利", "£1,628.89"], { workedOutFrom: "复利公式" })),
    ).toBe("content.example.visual.workedOutFrom must keep the number 1 exactly as it is.");
    expect(visualNumbersProblem(withVisuals, translatedWith(["复利", "£1,628.89"], { xLabel: "第 1 年起" }))).toBe(
      "content.example.visual.xLabel has a number the original hasn't: 1.",
    );
  });

  it("keeps a number in its own text: one moved to another cell is changed", () => {
    expect(visualNumbersProblem(withVisuals, translatedWith(["复利 £1,628.89", ""]))).toBe(
      "content.sections[0].visual.rows[1][0] has a number the original hasn't: 1628.89.",
    );
  });

  it("leaves the numbers in a Lesson's own text to the translation", () => {
    expect(
      visualNumbersProblem(withVisuals, translatedWith(["复利", "£1,628.89"], {}, "差距在十年后很明显。")),
    ).toBeNull();
    expect(visualNumbersProblem(lesson, lesson)).toBeNull();
  });
});
