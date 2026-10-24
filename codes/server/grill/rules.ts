// Grill rules (guide §1.3), pure: what the next Round asks, and how an event changes Grill progress. Handlers run
// them as a dry run before spending a Claude call. An event the progress doesn't allow throws a GrillRuleError.
import type { GrillProgress, IdeaStatus, Level, Question } from "../../shared/schemas";
import { GrillRuleError } from "../errors";

// Only the ids matter here, in Briefing order.
export type IdeaRef = { readonly id: string };

export type RoundSlot = { ideaIds: string[]; level: Level };

// The final kind joins with the Final round.
export type RoundPlan = { number: number; kind: "normal"; slots: RoundSlot[] };

export type GrillEvent =
  // Claude wrote the planned Round: one Question text per slot, in slot order.
  { type: "roundBuilt"; questions: string[] };

const maxQuestions = 5;

// Missed ideas first, then partial, then unseen; Briefing order within each.
const pickOrder: IdeaStatus[] = ["missed", "partial", "unseen"];

export function planNextRound(progress: GrillProgress, ideas: readonly IdeaRef[]): RoundPlan {
  if (progress.stage === "finished") throw new GrillRuleError("Grill has finished.");
  if (progress.stage === "final") throw new GrillRuleError("Final rounds aren't planned yet.");
  const last = progress.rounds.at(-1);
  if (last !== undefined && !last.questions.every(isClosed)) {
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
  }
}

export function isClosed(question: Question): boolean {
  return question.verdicts !== undefined || question.gaveUp;
}

// At the Briefing every idea is unseen at Level 1, whatever was recorded before.
function ideaProgressOf(progress: GrillProgress, ideas: readonly IdeaRef[]): GrillProgress["ideaProgress"] {
  return ideas.map(({ id }) => {
    const recorded = progress.stage === "briefing" ? undefined : progress.ideaProgress.find((p) => p.ideaId === id);
    return recorded ?? { ideaId: id, status: "unseen", level: 1 };
  });
}
