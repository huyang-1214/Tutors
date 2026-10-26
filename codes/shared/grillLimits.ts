// Grill facts both the server's rules and the web's Question cards go by.
import {
  isChoiceFormat,
  type ChoiceQuestion,
  type GrillProgress,
  type IdeaStatus,
  type Level,
  type Question,
  type ShownChoiceQuestion,
  type Verdict,
} from "./schemas";

export const maxHints = 3;

// A saved Single or Multiple choice Question, with every choice part `questionSchema` holds it to.
export function isChoiceQuestion(question: Question): question is ChoiceQuestion {
  return isChoiceFormat(question.format);
}

// A Single or Multiple choice Question from a Session view. While it is open, its right options, explanation and
// quote are left out (`grillAsShown`), so the web reads them as optional.
export function isShownChoiceQuestion(question: Question): question is ShownChoiceQuestion {
  return isChoiceFormat(question.format);
}

// A choice Question's options at the indexes, in the options' order: the ones picked, or the right ones, as text.
export function optionsAt(question: ShownChoiceQuestion, indexes: readonly number[]): string[] {
  return question.choices.filter((_choice, index) => indexes.includes(index));
}

// Grill progress as a Session view sends it: an open choice Question without its right options, explanation and
// quote, so its answer can't be read in the browser before it is answered or given up.
export function grillAsShown(grill: GrillProgress): GrillProgress {
  return {
    ...grill,
    rounds: grill.rounds.map((round) => ({
      ...round,
      questions: round.questions.map((question) => {
        if (!isChoiceQuestion(question) || isQuestionClosed(question)) return question;
        const { correctIndexes: _correctIndexes, explanation: _explanation, quote: _quote, ...shown } = question;
        return shown;
      }),
    })),
  };
}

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
