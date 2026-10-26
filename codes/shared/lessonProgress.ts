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
// at a glance" from idea Lessons, "How it all fits together" from Review lessons (their titles are
// `strings.labels.referenceSheetTitles`).
const referenceSheets = [
  { path: "reference/key-ideas.html", from: "idea" },
  { path: "reference/how-it-all-fits.html", from: "review" },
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

// The Review lessons Learn has once every idea's Lesson is done: the ideas in Briefing order, in as few groups of at
// most six as hold them, as even as possible, larger groups first (7 ideas → 4 + 3, 13 → 5 + 4 + 4). A single idea
// has none: a Review lesson connects two or more.
export function planReviewLessons(ideas: readonly KeyIdea[]): string[][] {
  if (ideas.length < 2) return [];
  const count = Math.ceil(ideas.length / maxReviewIdeas);
  const smaller = Math.floor(ideas.length / count);
  const larger = ideas.length % count;
  const groups: string[][] = [];
  let next = 0;
  for (let group = 0; group < count; group++) {
    const size = group < larger ? smaller + 1 : smaller;
    groups.push(ideas.slice(next, next + size).map(({ id }) => id));
    next += size;
  }
  return groups;
}

const maxReviewIdeas = 6;

// Every idea's Lesson done now: Review lessons can be written. A Lesson written again has to be done again.
export function isReviewUnlocked(learn: LearnProgress, ideas: readonly KeyIdea[]): boolean {
  return ideas.every(({ id }) => {
    const lesson = ideaLessonOf(learn, id);
    return lesson !== undefined && isLessonDone(lesson);
  });
}

export function reviewLessonsOf(learn: LearnProgress): Lesson[] {
  return learn.lessons.filter(({ kind }) => kind === "review");
}

// The next planned group of ideas without a Review lesson, with its place among the planned ones (1-based), or
// undefined once every group has one.
export function nextReviewGroup(
  learn: LearnProgress,
  ideas: readonly KeyIdea[],
): { ideaIds: string[]; number: number; of: number } | undefined {
  const plan = planReviewLessons(ideas);
  const written = reviewLessonsOf(learn).map(({ ideaIds }) => ideaIds.join(" "));
  const index = plan.findIndex((group) => !written.includes(group.join(" ")));
  const group = plan[index];
  return group === undefined ? undefined : { ideaIds: group, number: index + 1, of: plan.length };
}

// Finished: every idea's Lesson done, and every planned Review lesson written and done. Done-ness follows the Quiz
// answers, so a Lesson written again has to be done again.
export function isLearnFinished(learn: LearnProgress, ideas: readonly KeyIdea[]): boolean {
  const reviews = reviewLessonsOf(learn);
  return (
    isReviewUnlocked(learn, ideas) && reviews.length === planReviewLessons(ideas).length && reviews.every(isLessonDone)
  );
}

// The next Key idea to learn: the first, in learning order, without a done Lesson, other than `skipping` (the idea
// whose Lesson is open, so "Next lesson" always moves on; its unfinished Quiz waits in the list). Undefined once no
// other idea is left.
export function pickNextIdea(
  ideas: readonly KeyIdea[],
  learn: LearnProgress,
  grill: GrillProgress | null,
  skipping?: string,
): KeyIdea | undefined {
  return ideasInLearningOrder(ideas, grill).find((idea) => {
    if (idea.id === skipping) return false;
    const lesson = ideaLessonOf(learn, idea.id);
    return lesson === undefined || !isLessonDone(lesson);
  });
}
