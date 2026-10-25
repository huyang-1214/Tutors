// Grill facts both the server's rules and the web's Question cards go by.
import type { GrillProgress, IdeaStatus, Level, Question, Verdict } from "./schemas";

export const maxHints = 3;

// A Question is closed once it has Verdicts or a Give up.
export function isQuestionClosed(question: Question): boolean {
  return question.verdicts !== undefined || question.gaveUp;
}

// A closed Question that counts short of correct on some idea: judged so, given up on, or right only after a Hint.
export function wasQuestionMissed(question: Question): boolean {
  return (question.verdicts ?? []).some(({ verdict }) => countedVerdict(verdict, question) !== "correct");
}

// An idea's Status and Level; every idea is unseen at Warm-up until Round 1 starts.
export function ideaStandingOf(grill: GrillProgress, ideaId: string): { status: IdeaStatus; level: Level } {
  return grill.ideaProgress.find((standing) => standing.ideaId === ideaId) ?? { status: "unseen", level: 1 };
}

// A correct Answer given after a Hint counts as partial; the Verdict itself keeps what Claude said.
export function countedVerdict<V extends Verdict>(verdict: V, question: Question): V | "partial" {
  return verdict === "correct" && question.hints.length > 0 ? "partial" : verdict;
}
