// The Grill Tutor: one method per step. It hides the prompts (guide §3.6), the Grill instruction file, the reply
// schemas and checks, and everything the step caller does.
import { countedVerdict, ideaStandingOf, maxHints } from "../../shared/grillLimits";
import { levelNames } from "../../shared/levels";
import type { GlossaryTerm, GrillProgress, GrillSummary, Language, Level, Question, Round } from "../../shared/schemas";
import type { GradedVerdict, RoundPlan } from "../grill/rules";
import { grillInstructions } from "./instructions";
import { createModeSteps, type ConversationCall, type ModeSteps } from "./modeSteps";
import { directionsLine, freshContext, glossaryLine, ideaLine, ideaOf, oneLine } from "./promptLines";
import {
  buildRoundReplySchema,
  explainReplySchema,
  gradeReplySchema,
  hintReplySchema,
  sideQuestionReplySchema,
  summarizeReplySchema,
  type BuildRoundReply,
  type GradeReply,
  type SummarizeReply,
} from "./replySchemas";
import type { ClaudeRunner } from "./runner";
import { callStep, mergeGlossary } from "./stepCaller";

export type BuiltRound = {
  // One Question text per slot of the plan, in slot order.
  questions: string[];
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type Graded = {
  // One per tested idea.
  verdicts: GradedVerdict[];
  feedback: string;
  // Present whenever a Verdict is short of correct.
  quote?: Question["quote"];
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type Hinted = {
  hint: string;
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type Explained = {
  explanation: string;
  quote: NonNullable<Question["quote"]>;
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type SideQuestionAnswered = {
  // Stored as Claude gave it; `isHint` marks a Hint for an open Question the answer would otherwise give away.
  sideAnswer: Omit<GrillProgress["sideQuestions"][number], "question" | "simpler">;
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type Summarized = {
  // One takeaway per Key idea, in Briefing order.
  summary: GrillSummary;
  sdkSessionId: string;
};

// The Briefing, looking up added ideas, Simplify and Compact, in Grill's conversation, plus Grill's own steps.
export type GrillTutor = ModeSteps & {
  // `earlierRounds` are Grill's Rounds so far: each idea asked before is followed up from a new angle.
  buildRound(call: ConversationCall & { plan: RoundPlan; earlierRounds: readonly Round[] }): Promise<BuiltRound>;
  grade(call: ConversationCall & { question: Question; answer: string }): Promise<Graded>;
  // The next Hint for the Question, more detailed than the ones it already has.
  hint(call: ConversationCall & { question: Question }): Promise<Hinted>;
  // The full answer to a Question the learner said "I don't know" to.
  explain(call: ConversationCall & { question: Question }): Promise<Explained>;
  // An answer from the Documents, or a Hint when it would give away one of the `openQuestions`.
  answerSideQuestion(
    call: ConversationCall & { question: string; openQuestions: readonly Question[] },
  ): Promise<SideQuestionAnswered>;
  // The Summary of Grill's progress: written once Grill has finished, or as the Summary so far.
  summarize(call: ConversationCall & { grill: GrillProgress }): Promise<Summarized>;
};

// `language` is read as each call is made.
export function createGrillTutor(runner: ClaudeRunner, language: () => Language): GrillTutor {
  return {
    ...createModeSteps(runner, { mode: "grill", instructions: grillInstructions }, language),

    async buildRound({ session, sessionFolder, sdkSessionId, signal, plan, earlierRounds }) {
      const slots = plan.slots.map((slot, index) => ({
        number: index + 1,
        level: slot.level,
        ideas: slot.ideaIds.map((ideaId) => ideaOf(session, ideaId)),
      }));
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "buildRound",
        context: {
          round: plan.number,
          kind: plan.kind,
          slots: slots.map(({ number, level, ideas }) => ({
            number,
            level,
            ideas: ideas.map(({ id, title }) => ({ id, title })),
          })),
        },
        prompt: [
          ...(plan.kind === "final"
            ? [
                `Step: final round ${plan.number}.`,
                "Write exactly one question per numbered slot. Each is at Grill level and needs every idea in its slot together: connect them, compare them, or argue a trade-off between them.",
              ]
            : [`Step: round ${plan.number}.`, "Write exactly one question per numbered slot, at its level."]),
          "Where an idea was asked before (listed under it), come at it from a new angle: a different question, never the earlier one reworded.",
          ...slots.flatMap(({ number, level, ideas }) => [
            `${number}. ${levelLabel(level)}`,
            ...ideas.flatMap((idea) => [ideaLine(idea), ...askedBeforeLines(idea.id, earlierRounds)]),
          ]),
          glossaryLine(session),
          "Return the questions with their slot number and text.",
        ].join("\n"),
        replySchema: buildRoundReplySchema,
        fileNames: session.files.map(({ name }) => name),
        checkReply: (reply) => slotNumbersProblem(reply, slots.length),
        mode: "grill",
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions: grillInstructions,
        signal,
        freshContext: freshContext(session),
      });
      return {
        questions: [...reply.questions].sort((a, b) => a.number - b.number).map(({ text }) => text),
        glossary: mergeGlossary(session.glossary, reply.newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async grade({ session, sessionFolder, sdkSessionId, signal, question, answer }) {
      const ideas = question.ideaIds.map((ideaId) => ideaOf(session, ideaId));
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "grade",
        context: {
          questionId: question.id,
          question: question.text,
          level: question.level,
          ideas: ideas.map(({ id, title, sources }) => ({ id, title, sources })),
          hints: question.hints,
          answer,
        },
        prompt: [
          "Step: grading.",
          questionLine(question),
          "It tests:",
          ...ideas.map(ideaLine),
          ...question.hints.map((hint, index) => `Hint ${index + 1} you gave before this answer: ${hint}`),
          `The learner's answer: ${answer}`,
          glossaryLine(session),
          ...(question.hints.length > 0
            ? ["Grade the answer itself; the app already counts an answer given after a hint as partial."]
            : []),
          "Return a verdict for each tested idea, feedback, and a quote with its location when the answer is short of correct.",
        ].join("\n"),
        replySchema: gradeReplySchema,
        fileNames: session.files.map(({ name }) => name),
        checkReply: (reply) => verdictsProblem(reply, question.ideaIds) ?? missingQuoteProblem(reply),
        mode: "grill",
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions: grillInstructions,
        signal,
        freshContext: freshContext(session),
      });
      return {
        verdicts: reply.verdicts,
        feedback: reply.feedback,
        ...(reply.quote === undefined ? {} : { quote: reply.quote }),
        glossary: mergeGlossary(session.glossary, reply.newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async hint({ session, sessionFolder, sdkSessionId, signal, question }) {
      const hintNumber = question.hints.length + 1;
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "hint",
        context: { questionId: question.id, question: question.text, hintNumber, hints: question.hints },
        prompt: [
          `Step: hint ${hintNumber} of ${maxHints}.`,
          questionLine(question),
          ...question.hints.map((hint, index) => `Hint ${index + 1} already given: ${hint}`),
          `Write hint ${hintNumber}: a nudge towards the answer, more detailed than any earlier hint, that still leaves the learner to work out the answer. Point at the idea, never at a page or slide.`,
          glossaryLine(session),
        ].join("\n"),
        replySchema: hintReplySchema,
        fileNames: session.files.map(({ name }) => name),
        mode: "grill",
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions: grillInstructions,
        signal,
        freshContext: freshContext(session),
      });
      return {
        hint: reply.hint,
        glossary: mergeGlossary(session.glossary, reply.newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async explain({ session, sessionFolder, sdkSessionId, signal, question }) {
      const ideas = question.ideaIds.map((ideaId) => ideaOf(session, ideaId));
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "explain",
        context: {
          questionId: question.id,
          question: question.text,
          ideas: ideas.map(({ id, title, sources }) => ({ id, title, sources })),
        },
        prompt: [
          "Step: explanation.",
          `The learner said "I don't know" to: ${question.text}`,
          ...ideas.map(ideaLine),
          "Explain the answer simply and kindly, plus the shortest passage from the documents that settles it, quoted exactly with its location.",
          glossaryLine(session),
        ].join("\n"),
        replySchema: explainReplySchema,
        fileNames: session.files.map(({ name }) => name),
        mode: "grill",
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions: grillInstructions,
        signal,
        freshContext: freshContext(session),
      });
      return {
        explanation: reply.explanation,
        quote: reply.quote,
        glossary: mergeGlossary(session.glossary, reply.newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async answerSideQuestion({ session, sessionFolder, sdkSessionId, signal, question, openQuestions }) {
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "sideQuestion",
        context: {
          question,
          openQuestions: openQuestions.map(({ id, text }) => ({ questionId: id, question: text })),
        },
        prompt: [
          "Step: side question.",
          `The learner asks: ${question}`,
          "Questions the learner still has to answer:",
          ...(openQuestions.length === 0 ? ["- (none)"] : openQuestions.map(({ text }) => `- ${oneLine(text)}`)),
          "If answering would give away the answer to one of those questions, reply with a hint for it instead and set isHint to true.",
          "Otherwise answer from the documents in plain words, with the location you took it from, and set isHint to false.",
          glossaryLine(session),
        ].join("\n"),
        replySchema: sideQuestionReplySchema,
        fileNames: session.files.map(({ name }) => name),
        mode: "grill",
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions: grillInstructions,
        signal,
        freshContext: freshContext(session),
      });
      const { newGlossaryTerms, ...sideAnswer } = reply;
      return {
        sideAnswer,
        glossary: mergeGlossary(session.glossary, newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async summarize({ session, sessionFolder, sdkSessionId, signal, grill }) {
      const finished = grill.stage === "finished";
      const ideas = session.ideas.map((idea) => ({ idea, status: ideaStandingOf(grill, idea.id).status }));
      const ideaIds = session.ideas.map(({ id }) => id);
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "summarize",
        context: { finished, ideas: ideas.map(({ idea: { id, title }, status }) => ({ id, title, status })) },
        prompt: [
          finished
            ? "Step: summary. Grill has finished."
            : "Step: summary. Grill is still going: this is a summary so far, and the learner will carry on; unseen ideas haven't been questioned yet.",
          directionsLine(session),
          ...ideas.map(({ idea, status }) => `${ideaLine(idea)} Status: ${status}.`),
          "Return an overview (2 to 4 sentences: where the learner stands and what to revisit) and one takeaway per key idea: one line on what to remember about it.",
        ].join("\n"),
        replySchema: summarizeReplySchema,
        fileNames: session.files.map(({ name }) => name),
        checkReply: (reply) => takeawaysProblem(reply, ideaIds),
        mode: "grill",
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions: grillInstructions,
        signal,
        freshContext: freshContext(session),
      });
      return {
        summary: {
          overview: reply.overview,
          takeaways: ideaIds.flatMap((ideaId) => reply.takeaways.filter((takeaway) => takeaway.ideaId === ideaId)),
        },
        sdkSessionId: conversation,
      };
    },
  };
}

function questionLine(question: Question): string {
  return `Question (${levelLabel(question.level)}): ${question.text}`;
}

// Every closed Question on the idea so far, oldest first, with the learner's Answer and the idea's Verdict as counted.
function askedBeforeLines(ideaId: string, rounds: readonly Round[]): string[] {
  return rounds.flatMap(({ questions }) =>
    questions.flatMap((question) => {
      const verdict = question.verdicts?.find((judged) => judged.ideaId === ideaId)?.verdict;
      if (verdict === undefined) return [];
      const answer = question.answer === undefined ? "I don't know" : oneLine(question.answer);
      return [
        `Asked before on ${ideaId}: "${oneLine(question.text)}". Answer: "${answer}" (${countedVerdict(verdict, question)}).`,
      ];
    }),
  );
}

function levelLabel(level: Level): string {
  return `${levelNames[level]}, level ${level}`;
}

// One Question per slot: the numbers are exactly 1 to the slot count.
function slotNumbersProblem(reply: BuildRoundReply, slotCount: number): string | null {
  const numbers = reply.questions.map(({ number }) => number).sort((a, b) => a - b);
  if (numbers.length === slotCount && numbers.every((number, index) => number === index + 1)) return null;
  const expected = slotCount === 1 ? "number the question 1" : `number the questions 1 to ${slotCount}, once each`;
  return `${expected} (got ${numbers.join(", ")}).`;
}

// One Verdict for each tested idea, and none for another.
function verdictsProblem(reply: GradeReply, ideaIds: readonly string[]): string | null {
  const given = reply.verdicts.map(({ ideaId }) => ideaId);
  if (given.length === ideaIds.length && ideaIds.every((id) => given.includes(id))) return null;
  return `give one verdict for each of ${ideaIds.join(", ")}, and no other (got ${given.join(", ")}).`;
}

// One takeaway per Key idea, and none for another.
function takeawaysProblem(reply: SummarizeReply, ideaIds: readonly string[]): string | null {
  const given = reply.takeaways.map(({ ideaId }) => ideaId);
  if (given.length === ideaIds.length && ideaIds.every((id) => given.includes(id))) return null;
  return `give one takeaway for each of ${ideaIds.join(", ")}, once each (got ${given.join(", ") || "none"}).`;
}

// Anything short of correct is settled by a quote from the Documents.
function missingQuoteProblem(reply: GradeReply): string | null {
  if (reply.quote !== undefined || reply.verdicts.every(({ verdict }) => verdict === "correct")) return null;
  return "quote the passage that settles it, with its location: the answer is short of correct.";
}
