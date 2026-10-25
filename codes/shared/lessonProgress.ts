// Where Learn stands, worked out the same way by server and web: which Lessons are done, and which Key idea to learn
// next. Done-ness is never stored: it follows from the Quiz answers.
import { ideaStandingOf } from "./grillLimits";
import type { GrillProgress, IdeaStatus, KeyIdea, LearnProgress, Lesson, QuizQuestion } from "./schemas";

// Right when the choices picked are exactly the correct ones.
export function isQuizAnswerCorrect(question: QuizQuestion, chosenIndexes: readonly number[]): boolean {
  const chosen = new Set(chosenIndexes);
  return chosen.size === question.correctIndexes.length && question.correctIndexes.every((index) => chosen.has(index));
}

// A Lesson is done once every Quiz question has an answer.
export function isLessonDone(lesson: Lesson): boolean {
  return lesson.quiz.every((question) => question.chosenIndexes !== undefined);
}

// Learn's printable reference sheets, by their path in `learn/`. Each exists once a Lesson of its kind does: "Key ideas
// at a glance" from idea Lessons, "How it all fits together" from Review lessons.
export const referenceSheets = [
  { path: "reference/key-ideas.html", title: "Key ideas at a glance", from: "idea" },
  { path: "reference/how-it-all-fits.html", title: "How it all fits together", from: "review" },
] as const;

export type ReferenceSheet = (typeof referenceSheets)[number];

export function writtenReferenceSheets(learn: LearnProgress): ReferenceSheet[] {
  return referenceSheets.filter(({ from }) => learn.lessons.some(({ kind }) => kind === from));
}

// The Lesson on one Key idea, if it has been written.
export function ideaLessonOf(learn: LearnProgress, ideaId: string): Lesson | undefined {
  return learn.lessons.find((lesson) => lesson.kind === "idea" && lesson.ideaIds[0] === ideaId);
}

const learningOrder: readonly IdeaStatus[] = ["missed", "partial", "unseen", "understood"];

// The Key ideas in the order Learn teaches them: by Grill Status, missed first and understood last, then in Briefing
// order (Briefing order alone when Grill hasn't run).
export function ideasInLearningOrder(ideas: readonly KeyIdea[], grill: GrillProgress | null): KeyIdea[] {
  if (grill === null) return [...ideas];
  const rank = (idea: KeyIdea) => learningOrder.indexOf(ideaStandingOf(grill, idea.id).status);
  return ideas
    .map((idea, index) => ({ idea, index }))
    .sort((a, b) => rank(a.idea) - rank(b.idea) || a.index - b.index)
    .map(({ idea }) => idea);
}

// The next Key idea to learn: the first, in learning order, without a done Lesson. Undefined once every idea's
// Lesson is done.
export function pickNextIdea(
  ideas: readonly KeyIdea[],
  learn: LearnProgress,
  grill: GrillProgress | null,
): KeyIdea | undefined {
  return ideasInLearningOrder(ideas, grill).find((idea) => {
    const lesson = ideaLessonOf(learn, idea.id);
    return lesson === undefined || !isLessonDone(lesson);
  });
}
