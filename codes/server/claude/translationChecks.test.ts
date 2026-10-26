import { describe, expect, it } from "vitest";
import { mathsProblem, quotesIn, quotesProblem, structureProblem } from "./translationChecks";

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
