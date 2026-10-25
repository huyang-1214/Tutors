import { describe, expect, it } from "vitest";
import { isLearnFinished, planReviewLessons } from "../../shared/lessonProgress";
import type { GrillProgress, KeyIdea, LearnProgress, Lesson, QuizQuestion } from "../../shared/schemas";
import { applyLearnEvent, ideaToTeach, lessonFileName, nextLessonNumber, shuffleQuiz } from "./rules";

const ideas: KeyIdea[] = [1, 2, 3, 4].map((n) => ({ id: `i${n}`, title: `Idea ${n}`, description: "", sources: [] }));

const question = (choices: string[], correctIndexes: number[]): QuizQuestion => ({
  question: "Which?",
  kind: correctIndexes.length === 1 ? "single" : "multiple",
  choices,
  correctIndexes,
  explanation: "Because.",
});

const lessonOn = (ideaId: string, number: number): Lesson => ({
  number,
  kind: "idea",
  ideaIds: [ideaId],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: `${String(number).padStart(4, "0")}-lesson.html`,
  content: {
    title: "Lesson",
    whyItMatters: "Why.",
    sections: [{ heading: "H", text: "T", sources: [{ file: "a.pdf" }] }],
    example: { text: "E" },
    recap: ["R"],
    buildsOnIdeaIds: [],
    referenceEntries: [],
  },
  quiz: [question(["a", "b", "c"], [0]), question(["a", "b", "c"], [0])],
});

const active = (lessons: Lesson[] = []): LearnProgress => ({ stage: "active", lessons, sideQuestions: [] });

const grillWith = (statuses: Record<string, GrillProgress["ideaProgress"][number]["status"]>): GrillProgress => ({
  stage: "active",
  ideaProgress: Object.entries(statuses).map(([ideaId, status]) => ({ ideaId, status, level: 2 })),
  rounds: [],
  sideQuestions: [],
});

describe("shuffleQuiz", () => {
  const quiz = [
    question(["sun", "wind", "cold", "moon"], [0]),
    question(["sea", "sky", "land", "rock", "ice"], [1, 3]),
  ];

  it("gives the same order every time for the same lesson number", () => {
    expect(shuffleQuiz(quiz, 3)).toEqual(shuffleQuiz(quiz, 3));
  });

  it("keeps every choice and moves the correct indexes with their choices", () => {
    for (const lessonNumber of [1, 2, 3, 7, 42]) {
      const shuffled = shuffleQuiz(quiz, lessonNumber);
      shuffled.forEach((shuffledQuestion, index) => {
        const original = quiz[index]!;
        expect([...shuffledQuestion.choices].sort()).toEqual([...original.choices].sort());
        expect(shuffledQuestion.correctIndexes.map((correct) => shuffledQuestion.choices[correct]).sort()).toEqual(
          original.correctIndexes.map((correct) => original.choices[correct]).sort(),
        );
      });
    }
  });

  it("moves Claude's correct choice away from the front for some lesson numbers", () => {
    const firstCorrect = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => shuffleQuiz(quiz, n)[0]!.correctIndexes[0]);
    expect(new Set(firstCorrect).size).toBeGreaterThan(1);
  });

  it("moves an answer already given with its choices", () => {
    const answered = [{ ...quiz[0]!, chosenIndexes: [2] }];
    const [shuffled] = shuffleQuiz(answered, 5);
    expect(shuffled!.choices[shuffled!.chosenIndexes![0]!]).toBe("cold");
  });
});

describe("lessonFileName", () => {
  it.each([
    [1, "Why water rises", "0001-why-water-rises.html"],
    [12, "  R = V / t: the rainfall rate!  ", "0012-r-v-t-the-rainfall-rate.html"],
    [3, "Évaporation et café", "0003-evaporation-et-cafe.html"],
    [4, "???", "0004-lesson.html"],
    [
      5,
      "A very long title that goes on and on well past what any file name should ever need to hold",
      "0005-a-very-long-title-that-goes-on-and-on-well-past-what-any.html",
    ],
  ])("names lesson %i “%s” %s", (number, title, fileName) => {
    expect(lessonFileName(number, title)).toBe(fileName);
  });
});

describe("nextLessonNumber", () => {
  it.each([
    [[], 1],
    [[lessonOn("i1", 1), lessonOn("i2", 2)], 3],
    [[lessonOn("i1", 4)], 5],
  ])("follows the highest number so far", (lessons, next) => {
    expect(nextLessonNumber(active(lessons))).toBe(next);
  });
});

describe("ideaToTeach", () => {
  it("takes the idea named, when it has no Lesson", () => {
    expect(ideaToTeach(active(), ideas, null, "i3").id).toBe("i3");
  });

  it.each([
    ["one with a Lesson", "i1", "There is already a lesson on i1."],
    ["one the Session doesn't have", "i9", "There is no key idea i9."],
  ])("refuses %s", (_case, ideaId, error) => {
    expect(() => ideaToTeach(active([lessonOn("i1", 1)]), ideas, null, ideaId)).toThrow(error);
  });

  it("picks the first idea in Briefing order without a Lesson when Grill hasn't run", () => {
    expect(ideaToTeach(active([lessonOn("i1", 1)]), ideas, null).id).toBe("i2");
  });

  it("picks by Grill Status: missed, then partial, then unseen, then understood", () => {
    const grill = grillWith({ i1: "understood", i2: "partial", i3: "unseen", i4: "missed" });
    expect(ideaToTeach(active(), ideas, grill).id).toBe("i4");
    expect(ideaToTeach(active([lessonOn("i4", 1)]), ideas, grill).id).toBe("i2");
    expect(ideaToTeach(active([lessonOn("i4", 1), lessonOn("i2", 2), lessonOn("i3", 3)]), ideas, grill).id).toBe("i1");
  });

  it("refuses once every idea has a Lesson", () => {
    const lessons = ideas.map(({ id }, index) => lessonOn(id, index + 1));
    expect(() => ideaToTeach(active(lessons), ideas, null)).toThrow("Every key idea has a lesson.");
  });
});

describe("applyLearnEvent", () => {
  it("moves Learn past its Briefing once", () => {
    const briefing: LearnProgress = { stage: "briefing", lessons: [], sideQuestions: [] };
    expect(applyLearnEvent(briefing, ideas, { type: "briefingAccepted" }).stage).toBe("active");
    expect(() => applyLearnEvent(active(), ideas, { type: "briefingAccepted" })).toThrow(
      "Learn has already gone past its Briefing.",
    );
  });

  it("adds a written Lesson only while Learn is active", () => {
    const lesson = lessonOn("i1", 1);
    expect(applyLearnEvent(active(), ideas, { type: "lessonWritten", lesson }).lessons).toEqual([lesson]);
    const briefing: LearnProgress = { stage: "briefing", lessons: [], sideQuestions: [] };
    expect(() => applyLearnEvent(briefing, ideas, { type: "lessonWritten", lesson })).toThrow(
      "Start learning from the Briefing first.",
    );
  });
});

const answered = (lesson: Lesson): Lesson => ({
  ...lesson,
  quiz: lesson.quiz.map((question) => ({ ...question, chosenIndexes: [0] })),
});

const reviewOn = (ideaIds: string[], number: number): Lesson => ({
  ...lessonOn(ideaIds[0]!, number),
  kind: "review",
  ideaIds,
});

describe("answering a Quiz question", () => {
  const quizAnswered = (lessonNumber: number, questionIndex: number, chosenIndexes: number[]) =>
    ({ type: "quizAnswered", lessonNumber, questionIndex, chosenIndexes }) as const;

  it("keeps the answer, sorted, replacing an earlier one", () => {
    const once = applyLearnEvent(active([lessonOn("i1", 1)]), ideas, quizAnswered(1, 1, [2]));
    const again = applyLearnEvent(once, ideas, quizAnswered(1, 1, [1]));

    expect(once.lessons[0]!.quiz[1]!.chosenIndexes).toEqual([2]);
    expect(again.lessons[0]!.quiz[1]!.chosenIndexes).toEqual([1]);
    expect(again.lessons[0]!.quiz[0]!.chosenIndexes).toBeUndefined();
  });

  it.each<[string, Lesson[], ReturnType<typeof quizAnswered>, string]>([
    ["a lesson that doesn't exist", [], quizAnswered(4, 0, [0]), "There is no lesson 4."],
    ["a question that doesn't exist", [lessonOn("i1", 1)], quizAnswered(1, 5, [0]), "Lesson 1 has no quiz question 6."],
    [
      "a choice that doesn't exist",
      [lessonOn("i1", 1)],
      quizAnswered(1, 0, [3]),
      "That choice isn't one of the question's.",
    ],
    ["no choice", [lessonOn("i1", 1)], quizAnswered(1, 0, []), "Pick at least one choice."],
    ["two choices on a single question", [lessonOn("i1", 1)], quizAnswered(1, 0, [0, 1]), "Pick one choice."],
  ])("refuses %s", (_case, lessons, event, error) => {
    expect(() => applyLearnEvent(active(lessons), ideas, event)).toThrow(error);
  });

  it("is refused once Learn has finished", () => {
    const finished: LearnProgress = { stage: "finished", lessons: [lessonOn("i1", 1)], sideQuestions: [] };
    expect(() => applyLearnEvent(finished, ideas, quizAnswered(1, 0, [0]))).toThrow(
      "The quizzes can be answered only while Learn is going.",
    );
  });

  it("finishes Learn with the last answer of a Session's only Key idea, which has no Review lesson", () => {
    const one = [ideas[0]!];
    const halfDone: Lesson = {
      ...lessonOn("i1", 1),
      quiz: [{ ...lessonOn("i1", 1).quiz[0]!, chosenIndexes: [0] }, lessonOn("i1", 1).quiz[1]!],
    };

    expect(applyLearnEvent(active([halfDone]), one, quizAnswered(1, 1, [2])).stage).toBe("finished");
  });

  it("doesn't finish Learn while Review lessons are still to come", () => {
    const lessons = [
      answered(lessonOn("i1", 1)),
      answered(lessonOn("i2", 2)),
      answered(lessonOn("i3", 3)),
      lessonOn("i4", 4),
    ];
    const last = lessons.at(-1)!;
    const done = applyLearnEvent(active(lessons), ideas, quizAnswered(last.number, 0, [0]));
    const all = applyLearnEvent(done, ideas, quizAnswered(last.number, 1, [0]));

    expect(all.stage).toBe("active");
  });
});

describe("planReviewLessons", () => {
  const many = (count: number): KeyIdea[] =>
    Array.from({ length: count }, (_, index) => ({ id: `i${index + 1}`, title: "", description: "", sources: [] }));

  it.each([
    [1, []],
    [2, [2]],
    [6, [6]],
    [7, [4, 3]],
    [8, [4, 4]],
    [12, [6, 6]],
    [13, [5, 4, 4]],
    [15, [5, 5, 5]],
  ])("groups %i ideas into Review lessons of %j", (count, sizes) => {
    expect(planReviewLessons(many(count)).map((group) => group.length)).toEqual(sizes);
  });

  it("keeps Briefing order within and across the groups", () => {
    expect(planReviewLessons(many(7))).toEqual([
      ["i1", "i2", "i3", "i4"],
      ["i5", "i6", "i7"],
    ]);
  });
});

describe("isLearnFinished", () => {
  const allIdeaLessons = ideas.map(({ id }, index) => answered(lessonOn(id, index + 1)));

  it("needs every idea Lesson done and the one Review lesson for four ideas done", () => {
    expect(isLearnFinished(active(allIdeaLessons), ideas)).toBe(false);
    expect(isLearnFinished(active([...allIdeaLessons, reviewOn(["i1", "i2", "i3", "i4"], 5)]), ideas)).toBe(false);
    expect(isLearnFinished(active([...allIdeaLessons, answered(reviewOn(["i1", "i2", "i3", "i4"], 5))]), ideas)).toBe(
      true,
    );
  });

  it("isn't, while an idea Lesson written again is not done again", () => {
    const rewritten = [lessonOn("i1", 1), ...allIdeaLessons.slice(1), answered(reviewOn(["i1", "i2", "i3", "i4"], 5))];
    expect(isLearnFinished(active(rewritten), ideas)).toBe(false);
  });
});
