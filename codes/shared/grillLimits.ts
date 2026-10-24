// Grill facts both the server's rules and the web's Question cards go by.
import type { Question, Verdict } from "./schemas";

export const maxHints = 3;

// A Question is closed once it has Verdicts or a Give up.
export function isQuestionClosed(question: Question): boolean {
  return question.verdicts !== undefined || question.gaveUp;
}

// A correct Answer given after a Hint counts as partial; the Verdict itself keeps what Claude said.
export function countedVerdict<V extends Verdict>(verdict: V, question: Question): V | "partial" {
  return verdict === "correct" && question.hints.length > 0 ? "partial" : verdict;
}
