// Learn's rules (pure): which Key idea a Lesson may be written on, how a written Lesson is numbered, named and has its
// Quiz shuffled, and how Learn progress changes. Commands dry-run them before spending a Claude call.
import { ideaLessonOf, ideasInLearningOrder } from "../../shared/lessonProgress";
import type { GrillProgress, KeyIdea, LearnProgress, Lesson, LessonContent, QuizQuestion } from "../../shared/schemas";
import { LearnRuleError } from "../errors";

export type LearnEvent =
  // The learner started learning from the Briefing: the Key ideas lock.
  { type: "briefingAccepted" } | { type: "lessonWritten"; lesson: Lesson };

export function applyLearnEvent(learn: LearnProgress, event: LearnEvent): LearnProgress {
  switch (event.type) {
    case "briefingAccepted":
      if (learn.stage !== "briefing") throw new LearnRuleError("Learn has already gone past its Briefing.");
      return { ...learn, stage: "active" };
    case "lessonWritten":
      if (learn.stage !== "active") throw new LearnRuleError("Start learning from the Briefing first.");
      return { ...learn, lessons: [...learn.lessons, event.lesson] };
  }
}

// The Key idea a new Lesson is written on: `ideaId`'s, which must have none yet, else the first in learning order
// without one.
export function ideaToTeach(
  learn: LearnProgress,
  ideas: readonly KeyIdea[],
  grill: GrillProgress | null,
  ideaId?: string,
): KeyIdea {
  if (ideaId !== undefined) {
    const idea = ideas.find(({ id }) => id === ideaId);
    if (idea === undefined) throw new LearnRuleError(`There is no key idea ${ideaId}.`);
    if (ideaLessonOf(learn, ideaId) !== undefined) throw new LearnRuleError(`There is already a lesson on ${ideaId}.`);
    return idea;
  }
  const next = ideasInLearningOrder(ideas, grill).find(({ id }) => ideaLessonOf(learn, id) === undefined);
  if (next === undefined) throw new LearnRuleError("Every key idea has a lesson.");
  return next;
}

// A Lesson as Learn keeps it: numbered after every Lesson so far, named after its title, its Quiz shuffled.
export function newLesson(
  learn: LearnProgress,
  kind: Lesson["kind"],
  ideaIds: string[],
  content: LessonContent,
  quiz: readonly QuizQuestion[],
  createdAt: string,
): Lesson {
  const number = nextLessonNumber(learn);
  return {
    number,
    kind,
    ideaIds,
    createdAt,
    fileName: lessonFileName(number, content.title),
    content,
    quiz: shuffleQuiz(quiz, number),
  };
}

export function nextLessonNumber(learn: LearnProgress): number {
  return Math.max(0, ...learn.lessons.map(({ number }) => number)) + 1;
}

// `0003-why-water-rises.html`: the number, then the title's words in lowercase, dashed, accents dropped, cut to at
// most 60 characters at a word's end.
export function lessonFileName(number: number, title: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const cut = words.length <= maxSlugLength ? words : words.slice(0, maxSlugLength + 1).replace(/-[^-]*$/, "");
  return `${String(number).padStart(4, "0")}-${cut.slice(0, maxSlugLength) || "lesson"}.html`;
}

const maxSlugLength = 60;

// Claude's order of the choices gives nothing away: each question's choices are shuffled with a generator seeded by
// the lesson number × 1000 + the question's index, so the order is the same every time, and the correct indexes and
// any answer are moved with them.
export function shuffleQuiz(quiz: readonly QuizQuestion[], lessonNumber: number): QuizQuestion[] {
  return quiz.map((question, index) => {
    const random = mulberry32(lessonNumber * 1000 + index);
    // order[k] is the original index of the choice now at k.
    const order = question.choices.map((_, k) => k);
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [order[k], order[j]] = [order[j] as number, order[k] as number];
    }
    const moved = (original: number) => order.indexOf(original);
    return {
      ...question,
      choices: order.map((original) => question.choices[original] as string),
      correctIndexes: question.correctIndexes.map(moved).sort((a, b) => a - b),
      ...(question.chosenIndexes === undefined
        ? {}
        : { chosenIndexes: question.chosenIndexes.map(moved).sort((a, b) => a - b) }),
    };
  });
}

// A small seeded generator (mulberry32), giving numbers in [0, 1).
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
