// Grill rules (guide §1.3), pure: what the next Round asks, and how an event changes Grill progress. Handlers run
// them as a dry run before spending a Claude call. An event the progress doesn't allow throws a GrillRuleError.
import { countedVerdict, isQuestionClosed } from "../../shared/grillLimits";
import type { GrillProgress, IdeaStatus, Level, Question, Verdict } from "../../shared/schemas";
import { GrillRuleError } from "../errors";

// Only the ids matter here, in Briefing order.
export type IdeaRef = { readonly id: string };

export type RoundSlot = { ideaIds: string[]; level: Level };

// The final kind joins with the Final round.
export type RoundPlan = { number: number; kind: "normal"; slots: RoundSlot[] };

// Claude's judgement of an Answer for one tested idea; gave-up comes only from a Give up.
export type GradedVerdict = { ideaId: string; verdict: Exclude<Verdict, "gave-up"> };

export type GrillEvent =
  // Claude wrote the planned Round: one Question text per slot, in slot order.
  | { type: "roundBuilt"; questions: string[] }
  // Claude graded the learner's Answer to an open Question: one Verdict per tested idea.
  | {
      type: "answerGraded";
      questionId: string;
      answer: string;
      verdicts: GradedVerdict[];
      feedback: string;
      quote?: Question["quote"];
    };

const maxQuestions = 5;

// The lowest and highest Levels, and the Level a correct, unhinted Answer must reach to count as understood.
const minLevel: Level = 1;
const maxLevel: Level = 4;
const understoodFrom: Level = 3;

// Missed ideas first, then partial, then unseen; Briefing order within each.
const pickOrder: IdeaStatus[] = ["missed", "partial", "unseen"];

export function planNextRound(progress: GrillProgress, ideas: readonly IdeaRef[]): RoundPlan {
  if (progress.stage === "finished") throw new GrillRuleError("Grill has finished.");
  if (progress.stage === "final") throw new GrillRuleError("Final rounds aren't planned yet.");
  const last = progress.rounds.at(-1);
  if (last !== undefined && !last.questions.every(isQuestionClosed)) {
    throw new GrillRuleError("Answer every question in this round first.");
  }

  const current = ideaProgressOf(progress, ideas);
  const picked = pickOrder.flatMap((status) => current.filter((idea) => idea.status === status)).slice(0, maxQuestions);
  if (picked.length === 0) throw new GrillRuleError("Every key idea is understood.");
  return {
    number: progress.rounds.length + 1,
    kind: "normal",
    slots: picked.map(({ ideaId, level }) => ({ ideaIds: [ideaId], level })),
  };
}

export function applyGrillEvent(progress: GrillProgress, ideas: readonly IdeaRef[], event: GrillEvent): GrillProgress {
  switch (event.type) {
    case "roundBuilt": {
      const plan = planNextRound(progress, ideas);
      if (event.questions.length !== plan.slots.length) {
        throw new GrillRuleError(`The round has ${plan.slots.length} questions, not ${event.questions.length}.`);
      }
      const questions = plan.slots.map((slot, index): Question => ({
        id: `r${plan.number}q${index + 1}`,
        text: event.questions[index] ?? "",
        ideaIds: slot.ideaIds,
        level: slot.level,
        hints: [],
        gaveUp: false,
      }));
      return {
        ...progress,
        stage: "active",
        ideaProgress: ideaProgressOf(progress, ideas),
        rounds: [...progress.rounds, { number: plan.number, kind: plan.kind, questions }],
      };
    }

    case "answerGraded": {
      const question = questionToAnswer(progress, event.questionId);
      const judged = event.verdicts.map(({ ideaId }) => ideaId);
      if (judged.length !== question.ideaIds.length || !question.ideaIds.every((id) => judged.includes(id))) {
        throw new GrillRuleError(`The answer needs one verdict for each of ${question.ideaIds.join(", ")}.`);
      }
      const closed: Question = {
        ...question,
        answer: event.answer,
        verdicts: event.verdicts,
        feedback: event.feedback,
        ...(event.quote === undefined ? {} : { quote: event.quote }),
      };
      return {
        ...progress,
        ideaProgress: progress.ideaProgress.map((standing) => {
          const verdict = event.verdicts.find(({ ideaId }) => ideaId === standing.ideaId)?.verdict;
          return verdict === undefined
            ? standing
            : { ...standing, ...afterVerdict(countedVerdict(verdict, question), question.level, standing.level) };
        }),
        rounds: progress.rounds.map((round) => ({
          ...round,
          questions: round.questions.map((q) => (q.id === question.id ? closed : q)),
        })),
      };
    }
  }
}

// The open Question with this id, or a rule error: only an open Question takes an Answer.
export function questionToAnswer(progress: GrillProgress, questionId: string): Question {
  const question = progress.rounds.flatMap((round) => round.questions).find(({ id }) => id === questionId);
  if (question === undefined) throw new GrillRuleError(`There is no question ${questionId}.`);
  if (isQuestionClosed(question)) throw new GrillRuleError("That question is already answered.");
  return question;
}

// Correct → up a Level, partial → stay, wrong → down a Level. Understood needs correct at Apply or above.
function afterVerdict(
  verdict: GradedVerdict["verdict"],
  questionLevel: Level,
  level: Level,
): { status: IdeaStatus; level: Level } {
  switch (verdict) {
    case "correct":
      return {
        status: questionLevel >= understoodFrom ? "understood" : "partial",
        level: Math.min(level + 1, maxLevel) as Level,
      };
    case "partial":
      return { status: "partial", level };
    case "wrong":
      return { status: "missed", level: Math.max(level - 1, minLevel) as Level };
  }
}

// At the Briefing every idea is unseen at Level 1, whatever was recorded before.
function ideaProgressOf(progress: GrillProgress, ideas: readonly IdeaRef[]): GrillProgress["ideaProgress"] {
  return ideas.map(({ id }) => {
    const recorded = progress.stage === "briefing" ? undefined : progress.ideaProgress.find((p) => p.ideaId === id);
    return recorded ?? { ideaId: id, status: "unseen", level: 1 };
  });
}
