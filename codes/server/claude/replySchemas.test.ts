import { describe, expect, it } from "vitest";
import { visualSchema, type Visual } from "../../shared/schemas";
import { toClaudeJsonSchema } from "../../shared/toClaudeJsonSchema";
import * as replySchemas from "./replySchemas";

describe("the reply schemas sent to Claude", () => {
  it.each(Object.entries(replySchemas))("%s leaves out the records' bookkeeping", (_name, schema) => {
    expect(JSON.stringify(toClaudeJsonSchema(schema))).not.toMatch(/writtenIn|translations|editedByYou|rewordedByYou/);
  });

  // A Visual's kinds are told apart by `kind` alone, so `anyOf` says the same as zod's `oneOf`.
  it.each(Object.entries(replySchemas))("%s offers choices as anyOf, never oneOf", (_name, schema) => {
    expect(JSON.stringify(toClaudeJsonSchema(schema))).not.toMatch(/oneOf/);
  });
});

describe("the Lesson replies", () => {
  const sources = [{ file: "interest.pdf", page: 2 }];
  const visual: Visual = {
    kind: "table",
    summary: "Compound interest pulls ahead of simple interest.",
    sources,
    columns: ["Year", "Simple", "Compound"],
    rows: [["10", "£1,500", "£1,628.89"]],
  };
  const quizQuestion = {
    question: "Which grows faster?",
    kind: "single",
    choices: ["Compound", "Simple", "Neither"],
    correctIndexes: [0],
    explanation: "Interest earns interest.",
  };
  const lesson = {
    title: "Compound interest",
    whyItMatters: "Savings grow faster than you think.",
    sections: [{ heading: "What it is", text: "Interest on interest.", sources, visual }],
    example: { text: "£1,000 at 5% for 10 years.", visual: { ...visual, workedOutFrom: "A = P(1 + r)^t" } },
    recap: ["Interest earns interest.", "The gap widens."],
    buildsOnIdeaIds: [],
    referenceEntries: [],
    quiz: [quizQuestion, quizQuestion],
  };
  const review = {
    ...lesson,
    sections: lesson.sections.map((section) => ({ ...section, ideaIds: ["i1", "i2"] })),
    quiz: lesson.quiz.map((question) => ({ ...question, ideaIds: ["i1", "i2"] })),
  };

  it("take a Visual on a section and on the Example, in a Lesson, a Review lesson and their rewrites", () => {
    const marked = (reply: typeof lesson) => ({
      ...reply,
      sections: reply.sections.map((section) => ({ ...section, addedFromQuestion: true })),
    });
    expect(replySchemas.lessonReplySchema.parse(lesson)).toEqual(lesson);
    expect(replySchemas.reviewLessonReplySchema.parse(review)).toEqual(review);
    expect(replySchemas.lessonRewriteReplySchema.parse(marked(lesson))).toEqual(marked(lesson));
    expect(replySchemas.reviewLessonRewriteReplySchema.parse(marked(review))).toEqual(marked(review));
  });

  it.each([
    [1, true],
    [8, true],
    [0, false],
    [9, false],
  ])("take a Quiz of %i questions: %s", (count, taken) => {
    const ofCount = <R extends { quiz: unknown[] }>(reply: R) => ({
      ...reply,
      quiz: Array.from({ length: count }, () => reply.quiz[0]),
    });
    expect(replySchemas.lessonReplySchema.safeParse(ofCount(lesson)).success).toBe(taken);
    expect(replySchemas.reviewLessonReplySchema.safeParse(ofCount(review)).success).toBe(taken);
  });

  it("take a Visual breaking its schema, which only the Visual checks reject", () => {
    const long = { ...visual, rows: Array.from({ length: 21 }, () => visual.rows[0]) };
    const reply = { ...lesson, sections: [{ ...lesson.sections[0], visual: long }] };
    expect(replySchemas.lessonReplySchema.parse(reply)).toEqual(reply);
  });

  it("are sent to Claude with the full Visual shape", () => {
    const sent = toClaudeJsonSchema(replySchemas.lessonReplySchema) as {
      properties: {
        sections: { items: { properties: { visual: unknown } } };
        example: { properties: { visual: unknown } };
      };
    };
    const visualSent = sent.properties.sections.items.properties.visual;
    expect(visualSent).toEqual(toClaudeJsonSchema(visualSchema));
    expect(sent.properties.example.properties.visual).toEqual(visualSent);
    expect(JSON.stringify(visualSent)).toContain('"rows":{"minItems":1,"maxItems":20');
  });

  it("take a Lesson with no Visual", () => {
    const plain = { ...lesson, sections: [{ heading: "What it is", text: "Interest on interest.", sources }] };
    plain.example = { text: "£1,000 at 5% for 10 years." } as typeof lesson.example;
    expect(replySchemas.lessonReplySchema.safeParse(plain).success).toBe(true);
  });
});
