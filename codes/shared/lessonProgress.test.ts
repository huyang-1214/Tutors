import { describe, expect, it } from "vitest";
import { ideasInLearningOrder, isReviewUnlocked, nextReviewGroup, pickNextIdea } from "./lessonProgress";
import type { GrillProgress, KeyIdea, LearnProgress, Lesson } from "./schemas";

const ideas: KeyIdea[] = [1, 2, 3, 4].map((n) => ({ id: `i${n}`, title: `Idea ${n}`, description: "", sources: [] }));

const grill: GrillProgress = {
  stage: "active",
  ideaProgress: [
    { ideaId: "i1", status: "understood", level: 4 },
    { ideaId: "i2", status: "unseen", level: 1 },
    { ideaId: "i3", status: "partial", level: 2 },
    { ideaId: "i4", status: "missed", level: 1 },
  ],
  rounds: [],
  sideQuestions: [],
};

const lessonOn = (ideaId: string, done: boolean): Lesson => ({
  number: Number(ideaId.slice(1)),
  kind: "idea",
  ideaIds: [ideaId],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: `000${ideaId.slice(1)}-lesson.html`,
  content: {
    title: "Lesson",
    whyItMatters: "Why.",
    sections: [{ heading: "H", text: "T", sources: [{ file: "a.pdf" }] }],
    example: { text: "E" },
    recap: ["R"],
    buildsOnIdeaIds: [],
    referenceEntries: [],
  },
  quiz: [0, 1].map(() => ({
    question: "Which?",
    kind: "single" as const,
    choices: ["a", "b", "c"],
    correctIndexes: [0],
    explanation: "Because.",
    ...(done ? { chosenIndexes: [1] } : {}),
  })),
});

const learnWith = (lessons: Lesson[]): LearnProgress => ({ stage: "active", lessons, sideQuestions: [] });

describe("the learning order", () => {
  it("follows Grill's Statuses: missed, partial, unseen, then understood", () => {
    expect(ideasInLearningOrder(ideas, grill).map(({ id }) => id)).toEqual(["i4", "i3", "i2", "i1"]);
  });

  it("is Briefing order when Grill hasn't run", () => {
    expect(ideasInLearningOrder(ideas, null).map(({ id }) => id)).toEqual(["i1", "i2", "i3", "i4"]);
  });
});

describe("pickNextIdea", () => {
  it("picks the first idea in learning order without a done Lesson, a written but unfinished one included", () => {
    expect(pickNextIdea(ideas, learnWith([lessonOn("i4", true), lessonOn("i3", false)]), grill)?.id).toBe("i3");
    expect(pickNextIdea(ideas, learnWith([lessonOn("i4", true), lessonOn("i3", true)]), grill)?.id).toBe("i2");
  });

  it("skips the idea whose Lesson is open, so Next lesson never stays where it is", () => {
    const learn = learnWith([lessonOn("i4", true), lessonOn("i3", false)]);
    expect(pickNextIdea(ideas, learn, grill, "i3")?.id).toBe("i2");
    expect(pickNextIdea(ideas, learnWith(ideas.map(({ id }) => lessonOn(id, id === "i1"))), grill, "i1")?.id).toBe(
      "i4",
    );
  });

  it("picks nothing once every idea's Lesson is done, whatever the answers' rightness", () => {
    const allDone = learnWith(ideas.map(({ id }) => lessonOn(id, true)));
    expect(pickNextIdea(ideas, allDone, grill)).toBeUndefined();
  });
});

describe("the Review lessons", () => {
  const review = (ideaIds: string[], number: number, done: boolean): Lesson => ({
    ...lessonOn(ideaIds[0]!, done),
    number,
    kind: "review",
    ideaIds,
  });
  const allDone = ideas.map(({ id }) => lessonOn(id, true));

  it("unlock only while every idea's Lesson is done", () => {
    expect(isReviewUnlocked(learnWith(allDone), ideas)).toBe(true);
    expect(isReviewUnlocked(learnWith([...allDone.slice(1), lessonOn("i1", false)]), ideas)).toBe(false);
    expect(isReviewUnlocked(learnWith(allDone.slice(1)), ideas)).toBe(false);
  });

  it("come group by group, and stop once every planned group has one", () => {
    const many: KeyIdea[] = Array.from({ length: 7 }, (_, index) => ({
      id: `i${index + 1}`,
      title: "",
      description: "",
      sources: [],
    }));

    expect(nextReviewGroup(learnWith([]), many)).toEqual({ ideaIds: ["i1", "i2", "i3", "i4"], number: 1, of: 2 });
    expect(nextReviewGroup(learnWith([review(["i1", "i2", "i3", "i4"], 8, false)]), many)).toEqual({
      ideaIds: ["i5", "i6", "i7"],
      number: 2,
      of: 2,
    });
    expect(
      nextReviewGroup(
        learnWith([review(["i1", "i2", "i3", "i4"], 8, false), review(["i5", "i6", "i7"], 9, false)]),
        many,
      ),
    ).toBeUndefined();
  });
});
