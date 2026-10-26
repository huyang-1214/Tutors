// Grill rules (guide §1.3), pure: what the next Round asks, and how an event changes Grill progress. Handlers run
// them as a dry run before spending a Claude call. An event the progress doesn't allow throws a GrillRuleError.
import { countedVerdict, isChoiceQuestion, isQuestionClosed, maxHints } from "../../shared/grillLimits";
import type {
  ChoiceParts,
  ChoiceQuestion,
  GrillProgress,
  IdeaStatus,
  Language,
  Level,
  Question,
  Round,
  Verdict,
} from "../../shared/schemas";
import { GrillRuleError } from "../errors";
import { seedOf, shuffleChoices } from "../shuffle";

// Only the ids matter here, in Briefing order.
export type IdeaRef = { readonly id: string };

export type RoundSlot = { ideaIds: string[]; level: Level };

export type RoundPlan = { number: number; kind: Round["kind"]; slots: RoundSlot[] };

// Claude's judgement of an Answer for one tested idea; gave-up comes only from a Give up.
export type GradedVerdict = { ideaId: string; verdict: Exclude<Verdict, "gave-up"> };

// A Question as Claude wrote it for its slot: an Open answer's text alone, or a choice Question's text with its choice
// parts.
export type WrittenQuestion = { text: string; choice?: ChoiceParts };

export type GrillEvent =
  // Claude wrote the planned Round, in a Language: one Question per slot, in slot order.
  | { type: "roundBuilt"; questions: WrittenQuestion[]; writtenIn: Language }
  // Claude graded the learner's Answer to an open Question: one Verdict per tested idea.
  | {
      type: "answerGraded";
      questionId: string;
      answer: string;
      verdicts: GradedVerdict[];
      feedback: string;
      quote?: Question["quote"];
    }
  // The learner picked options on an open choice Question: the app checks them, with no Claude call.
  | { type: "choicesPicked"; questionId: string; picked: number[] }
  // Claude wrote the next Hint for an open Question.
  | { type: "hintGiven"; questionId: string; hint: string }
  // The learner said "I don't know" to an open Question, and Claude explained the answer.
  | { type: "gaveUp"; questionId: string; explanation: string; quote: NonNullable<Question["quote"]> }
  // Claude said a closed Question's feedback again, in simpler words.
  | { type: "feedbackSimplified"; questionId: string; simpler: string }
  // The learner started Grill over: back to the saved Briefing, every idea unseen at Warm-up.
  | { type: "startedOver" };

const maxQuestions = 5;
// A Final round Question connects at most this many ideas.
const maxFinalIdeas = 3;

// The lowest and highest Levels, and the Level a correct, unhinted Answer must reach to count as understood.
const minLevel: Level = 1;
const maxLevel: Level = 4;
const understoodFrom: Level = 3;
// Where an idea failed in a Final round starts again.
const finalFailLevel: Level = 3;

// Missed ideas first, then partial, then unseen; Briefing order within each.
const pickOrder: IdeaStatus[] = ["missed", "partial", "unseen"];

export function planNextRound(progress: GrillProgress, ideas: readonly IdeaRef[]): RoundPlan {
  if (progress.stage === "finished") throw new GrillRuleError("Grill has finished.");
  const last = progress.rounds.at(-1);
  if (last !== undefined && !last.questions.every(isQuestionClosed)) {
    throw new GrillRuleError("Answer every question in this round first.");
  }

  const number = progress.rounds.length + 1;
  const current = ideaProgressOf(progress, ideas);
  const picked = pickOrder.flatMap((status) => current.filter((idea) => idea.status === status)).slice(0, maxQuestions);
  // Once every idea is understood, only Final rounds are left.
  if (picked.length === 0) return { number, kind: "final", slots: finalSlots(progress, ideas) };
  return { number, kind: "normal", slots: picked.map(({ ideaId, level }) => ({ ideaIds: [ideaId], level })) };
}

// The next Final round's Questions: ideas this series of Final rounds hasn't covered yet, in Briefing order, as few
// Questions of 2 to 3 ideas as hold them (at most five), as even as possible. A lone leftover idea is paired with
// another.
function finalSlots(progress: GrillProgress, ideas: readonly IdeaRef[]): RoundSlot[] {
  const covered = coveredInThisSeries(progress);
  const uncovered = ideas.map(({ id }) => id).filter((id) => !covered.has(id));
  const taken = uncovered.slice(0, maxQuestions * maxFinalIdeas);
  const partner = ideas.find(({ id }) => id !== taken[0]);
  if (taken.length === 1 && partner !== undefined) taken.push(partner.id);

  const count = Math.ceil(taken.length / maxFinalIdeas);
  const slots: RoundSlot[] = [];
  let start = 0;
  for (let index = 0; index < count; index++) {
    // The larger groups first: the first `taken.length % count` groups get one idea more.
    const size = Math.floor(taken.length / count) + (index < taken.length % count ? 1 : 0);
    slots.push({ ideaIds: taken.slice(start, start + size), level: maxLevel });
    start += size;
  }
  return slots;
}

// The ideas the Final rounds since the last normal Round have tested. A failed Final round sends Grill back to
// normal Rounds, so every Final round of the series before the latest was passed.
function coveredInThisSeries(progress: GrillProgress): Set<string> {
  const lastNormal = progress.rounds.findLastIndex(({ kind }) => kind === "normal");
  const series = progress.rounds.slice(lastNormal + 1);
  return new Set(series.flatMap(({ questions }) => questions.flatMap(({ ideaIds }) => ideaIds)));
}

export function applyGrillEvent(progress: GrillProgress, ideas: readonly IdeaRef[], event: GrillEvent): GrillProgress {
  switch (event.type) {
    case "roundBuilt": {
      const plan = planNextRound(progress, ideas);
      if (event.questions.length !== plan.slots.length) {
        throw new GrillRuleError(`The round has ${plan.slots.length} questions, not ${event.questions.length}.`);
      }
      const questions = plan.slots.map((slot, index): Question => {
        const { text = "", choice } = event.questions[index] ?? {};
        return {
          id: `r${plan.number}q${index + 1}`,
          text,
          ideaIds: slot.ideaIds,
          level: slot.level,
          ...choice,
          hints: [],
          gaveUp: false,
        };
      });
      return {
        ...progress,
        stage: plan.kind === "final" ? "final" : "active",
        ideaProgress: ideaProgressOf(progress, ideas),
        rounds: [...progress.rounds, { number: plan.number, kind: plan.kind, questions, writtenIn: event.writtenIn }],
      };
    }

    case "answerGraded": {
      const question = questionToGrade(progress, event.questionId);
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
      return withQuestionClosed(progress, closed);
    }

    // One Verdict for every idea the Question tests, from the scoring rule; the explanation becomes the feedback, and
    // the quote written with the Question stays its quote.
    case "choicesPicked": {
      const question = questionToPick(progress, event.questionId);
      const picked = [...event.picked].sort((a, b) => a - b);
      if (new Set(picked).size !== picked.length) throw new GrillRuleError("Pick each option only once.");
      if (picked.some((index) => index >= question.choices.length)) {
        throw new GrillRuleError("That option isn't one of the question's.");
      }
      if (picked.length === 0) throw new GrillRuleError("Pick an option first.");
      if (question.format === "single" && picked.length !== 1) throw new GrillRuleError("Pick one option.");
      const verdict = choiceVerdict(question, picked);
      return withQuestionClosed(progress, {
        ...question,
        picked,
        verdicts: question.ideaIds.map((ideaId) => ({ ideaId, verdict })),
        feedback: question.explanation,
      });
    }

    case "hintGiven": {
      const question = questionToHint(progress, event.questionId);
      return { ...progress, rounds: withQuestion(progress, { ...question, hints: [...question.hints, event.hint] }) };
    }

    case "gaveUp": {
      const question = questionToAnswer(progress, event.questionId);
      return withQuestionClosed(progress, {
        ...question,
        gaveUp: true,
        verdicts: question.ideaIds.map((ideaId) => ({ ideaId, verdict: "gave-up" })),
        feedback: event.explanation,
        quote: event.quote,
      });
    }

    case "feedbackSimplified": {
      const question = questionToSimplify(progress, event.questionId);
      return { ...progress, rounds: withQuestion(progress, { ...question, simplerFeedback: event.simpler }) };
    }

    // Nothing is kept: no Rounds, Side questions, Summary or Claude conversation. At the Briefing every idea counts as
    // unseen at Level 1, so no standings are recorded.
    case "startedOver":
      return { stage: "briefing", ideaProgress: [], rounds: [], sideQuestions: [] };
  }
}

// Grill with this Question closed and each idea it tests moved by its Verdict. In a Final round, an idea short of
// correct and unhinted drops to partial at Apply; once the Round is closed, Grill goes back to normal Rounds if any
// idea failed, or finishes if this series of Final rounds has covered every idea.
function withQuestionClosed(progress: GrillProgress, closed: Question): GrillProgress {
  const final = progress.stage === "final";
  const rounds = withQuestion(progress, closed);
  const ideaProgress = progress.ideaProgress.map((standing) => {
    const verdict = closed.verdicts?.find(({ ideaId }) => ideaId === standing.ideaId)?.verdict;
    if (verdict === undefined) return standing;
    const counted = countedVerdict(verdict, closed);
    if (final)
      return counted === "correct" ? standing : { ...standing, status: "partial" as const, level: finalFailLevel };
    return { ...standing, ...afterVerdict(counted, closed.level, standing.level) };
  });

  const round = rounds.at(-1);
  if (!final || round === undefined || !round.questions.every(isQuestionClosed)) {
    return { ...progress, ideaProgress, rounds };
  }
  const passed = round.questions.every((question) =>
    (question.verdicts ?? []).every(({ verdict }) => countedVerdict(verdict, question) === "correct"),
  );
  const covered = coveredInThisSeries({ ...progress, rounds });
  const stage = !passed ? "active" : ideaProgress.every(({ ideaId }) => covered.has(ideaId)) ? "finished" : "final";
  return { ...progress, stage, ideaProgress, rounds };
}

// The open Question with this id and a Hint left, or a rule error.
export function questionToHint(progress: GrillProgress, questionId: string): Question {
  const question = questionToAnswer(progress, questionId);
  if (question.hints.length >= maxHints) throw new GrillRuleError("No hints left: answer, or say you don't know.");
  return question;
}

// The closed Question with this id, or a rule error: simplifying an open Question's feedback would fish for its answer.
export function questionToSimplify(progress: GrillProgress, questionId: string): Question & { feedback: string } {
  const question = questionOf(progress, questionId);
  if (!isQuestionClosed(question)) {
    throw new GrillRuleError("Answer that question first: only its feedback can be said again, simpler.");
  }
  if (question.feedback === undefined) throw new GrillRuleError("That question has no feedback to say again.");
  return { ...question, feedback: question.feedback };
}

// The Rounds with this Question in place of the one with its id.
function withQuestion(progress: GrillProgress, question: Question): GrillProgress["rounds"] {
  return progress.rounds.map((round) => ({
    ...round,
    questions: round.questions.map((q) => (q.id === question.id ? question : q)),
  }));
}

// The open Question with this id, or a rule error: only an open Question takes an Answer or a Give up.
export function questionToAnswer(progress: GrillProgress, questionId: string): Question {
  const question = questionOf(progress, questionId);
  if (isQuestionClosed(question)) throw new GrillRuleError("That question is already answered.");
  return question;
}

// The open Open answer Question with this id, or a rule error: only it takes a written Answer for Claude to grade.
export function questionToGrade(progress: GrillProgress, questionId: string): Question {
  const question = questionToAnswer(progress, questionId);
  if (isChoiceQuestion(question)) throw new GrillRuleError("Pick from that question's options.");
  return question;
}

// The open choice Question with this id, or a rule error: only it takes picked options.
function questionToPick(progress: GrillProgress, questionId: string): ChoiceQuestion {
  const question = questionToAnswer(progress, questionId);
  if (!isChoiceQuestion(question)) throw new GrillRuleError("That question takes a written answer.");
  return question;
}

function questionOf(progress: GrillProgress, questionId: string): Question {
  const question = progress.rounds.flatMap((round) => round.questions).find(({ id }) => id === questionId);
  if (question === undefined) throw new GrillRuleError(`There is no question ${questionId}.`);
  return question;
}

// A choice Answer's Verdict. Single choice: the right option is correct, any other wrong. Multiple choice: every right
// option and nothing wrong is correct, some right options and nothing wrong partial, any wrong pick wrong.
export function choiceVerdict(
  question: Pick<ChoiceQuestion, "format" | "correctIndexes">,
  picked: readonly number[],
): GradedVerdict["verdict"] {
  const chosen = new Set(picked);
  if ([...chosen].some((index) => !question.correctIndexes.includes(index))) return "wrong";
  if (question.correctIndexes.every((index) => chosen.has(index))) return "correct";
  return question.format === "multiple" && chosen.size > 0 ? "partial" : "wrong";
}

// The Round with each choice Question's options shuffled as it is saved, its right options (and any picks) moved with
// them. The seed is the Session's id and the Question's (which names the Round), so the order is the same every time.
export function withChoicesShuffled(round: Round, sessionId: string): Round {
  return {
    ...round,
    questions: round.questions.map((question) => {
      if (!isChoiceQuestion(question)) return question;
      const { choices, moved } = shuffleChoices(question.choices, seedOf(`${sessionId} ${question.id}`));
      const inNewOrder = (indexes: readonly number[]) => indexes.map(moved).sort((a, b) => a - b);
      return {
        ...question,
        choices,
        correctIndexes: inNewOrder(question.correctIndexes),
        ...(question.picked === undefined ? {} : { picked: inNewOrder(question.picked) }),
      };
    }),
  };
}

// Correct → up a Level, partial → stay, wrong or gave-up → down a Level. Understood needs correct at Apply or above.
function afterVerdict(verdict: Verdict, questionLevel: Level, level: Level): { status: IdeaStatus; level: Level } {
  switch (verdict) {
    case "correct":
      return {
        status: questionLevel >= understoodFrom ? "understood" : "partial",
        level: Math.min(level + 1, maxLevel) as Level,
      };
    case "partial":
      return { status: "partial", level };
    case "wrong":
    case "gave-up":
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
