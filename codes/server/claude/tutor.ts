// The Grill Tutor: one method per step. It hides the prompts (guide §3.6), the Grill instruction file, the reply
// schemas and checks, and everything the step caller does.
import { countedVerdict, ideaStandingOf, isChoiceQuestion, maxHints, optionsAt } from "../../shared/grillLimits";
import { levelNames } from "../../shared/levels";
import { allowedFormatsAt } from "../../shared/questionFormats";
import {
  choicePartsSchema,
  isChoiceFormat,
  type GlossaryTerm,
  type GrillProgress,
  type GrillSummary,
  type Language,
  type Level,
  type Question,
  type QuestionFormat,
  type Round,
} from "../../shared/schemas";
import type { GradedVerdict, RoundPlan, WrittenQuestion } from "../grill/rules";
import { grillInstructions } from "./instructions";
import {
  conversationRequest,
  createModeSteps,
  directionsNews,
  type ConversationCall,
  type ModeSetup,
  type ModeSteps,
} from "./modeSteps";
import { directionsLine, freshContext, glossaryLine, ideaLine, ideaOf, oneLine, orList } from "./promptLines";
import {
  buildRoundReplySchema,
  explainReplySchema,
  gradeReplySchema,
  hintReplySchema,
  sideQuestionReplySchema,
  summarizeReplySchema,
  type GradeReply,
  type SummarizeReply,
  type WrittenReply,
} from "./replySchemas";
import { needsVariety, roundHardProblems, roundSoftProblems, type SlotFormats } from "./roundChecks";
import type { CallSettings, ClaudeRunner } from "./runner";
import { callStep, markedWrittenIn } from "./stepCaller";

export type BuiltRound = {
  // One Question per slot of the plan, in slot order, a choice Question's options in Claude's order.
  questions: WrittenQuestion[];
  // The Language the Round was written in.
  writtenIn: Language;
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
};

export type Graded = {
  // One per tested idea.
  verdicts: GradedVerdict[];
  feedback: string;
  // The Language the feedback was written in.
  writtenIn: Language;
  // Present whenever a Verdict is short of correct.
  quote?: Question["quote"];
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
};

export type Hinted = {
  hint: string;
  // The Language the Hint was written in.
  writtenIn: Language;
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
};

export type Explained = {
  explanation: string;
  // The Language the explanation was written in.
  writtenIn: Language;
  quote: NonNullable<Question["quote"]>;
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
};

export type SideQuestionAnswered = {
  // Stored as Claude gave it, with the Language it was written in; `isHint` marks a Hint for an open Question the
  // answer would otherwise give away.
  sideAnswer: Omit<GrillProgress["sideQuestions"][number], "question" | "simpler" | "translations">;
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
};

export type Summarized = {
  // One takeaway per Key idea, in Briefing order, with the Language it was written in.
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

const grillSetup: ModeSetup = { mode: "grill", modeInstructions: grillInstructions };

// The Settings are read as each call is made; `grillFormats`, the Grill question formats Setting, as each Round is
// built.
export function createGrillTutor(
  runner: ClaudeRunner,
  settings: CallSettings,
  grillFormats: () => QuestionFormat[],
): GrillTutor {
  // What every Grill step sends besides its own prompt, context and checks.
  const stepBase = (call: ConversationCall) => ({
    ...conversationRequest(grillSetup, settings, call),
    fileNames: call.session.files.map(({ name }) => name),
    freshContext: freshContext(call.session),
    directionsChanged: directionsNews(call),
  });
  return {
    ...createModeSteps(runner, grillSetup, settings),

    async buildRound({ plan, earlierRounds, ...call }) {
      const { session } = call;
      // The Setting as it is now, each slot's formats by the format-per-Level rule.
      const ticked = grillFormats();
      const slots = plan.slots.map((slot, index) => ({
        number: index + 1,
        level: slot.level,
        formats: allowedFormatsAt(ticked, slot.level),
        ideas: slot.ideaIds.map((ideaId) => ideaOf(session, ideaId)),
      }));
      const withChoices = slots.some(({ formats }) => formats.some(isChoiceFormat));
      const base = stepBase(call);
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
        step: "buildRound",
        context: {
          round: plan.number,
          kind: plan.kind,
          slots: slots.map(({ number, level, formats, ideas }) => ({
            number,
            level,
            formats,
            ideas: ideas.map(({ id, title, sources }) => ({ id, title, sources })),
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
          ...slots.flatMap(({ number, level, formats, ideas }) => [
            `${number}. ${levelLabel(level)}`,
            formatLine(formats),
            ...ideas.flatMap((idea) => [ideaLine(idea), ...askedBeforeLines(idea.id, earlierRounds)]),
          ]),
          ...(withChoices ? choiceLines(slots) : []),
          glossaryLine(session),
          withChoices
            ? "Return the questions with their slot number, format and text, and for a single or multiple question its choices, correctIndexes, explanation and quote."
            : "Return the questions with their slot number and text.",
        ].join("\n"),
        replySchema: buildRoundReplySchema,
        ...base,
        // Hard and soft problems go in the one fix request together; after it, only a hard one fails the Round.
        checkReply: (reply) => {
          const hard = roundHardProblems(reply, slots, base.fileNames);
          return hard.length === 0 ? null : [...hard, ...roundSoftProblems(reply, slots)].join(" ");
        },
        softCheckReply: (reply) => roundSoftProblems(reply, slots).join(" ") || null,
      });
      return {
        questions: [...reply.questions].sort((a, b) => a.number - b.number).map(writtenQuestion),
        writtenIn,
        newGlossaryTerms: markedWrittenIn(reply.newGlossaryTerms ?? [], writtenIn),
        sdkSessionId: conversation,
      };
    },

    async grade({ question, answer, ...call }) {
      const { session } = call;
      const ideas = question.ideaIds.map((ideaId) => ideaOf(session, ideaId));
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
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
        ...stepBase(call),
        checkReply: (reply) => verdictsProblem(reply, question.ideaIds) ?? missingQuoteProblem(reply),
      });
      return {
        verdicts: reply.verdicts,
        feedback: reply.feedback,
        writtenIn,
        ...(reply.quote === undefined ? {} : { quote: reply.quote }),
        newGlossaryTerms: markedWrittenIn(reply.newGlossaryTerms ?? [], writtenIn),
        sdkSessionId: conversation,
      };
    },

    async hint({ question, ...call }) {
      const { session } = call;
      const hintNumber = question.hints.length + 1;
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
        step: "hint",
        context: { questionId: question.id, question: question.text, hintNumber, hints: question.hints },
        prompt: [
          `Step: hint ${hintNumber} of ${maxHints}.`,
          questionLine(question),
          ...(isChoiceQuestion(question)
            ? [
                `It is a ${question.format === "single" ? "single choice question (one option is right)" : "multiple choice question (select all that apply)"}. Its options:`,
                ...question.choices.map((option) => `- ${oneLine(option)}`),
              ]
            : []),
          ...question.hints.map((hint, index) => `Hint ${index + 1} already given: ${hint}`),
          `Write hint ${hintNumber}: a nudge towards the answer, more detailed than any earlier hint, that still leaves the learner to work out the answer. Point at the idea, never at a page or slide.`,
          ...(isChoiceQuestion(question)
            ? ["Never name an option or rule one out: the learner still has to pick for themselves."]
            : []),
          glossaryLine(session),
        ].join("\n"),
        replySchema: hintReplySchema,
        ...stepBase(call),
      });
      return {
        hint: reply.hint,
        writtenIn,
        newGlossaryTerms: markedWrittenIn(reply.newGlossaryTerms ?? [], writtenIn),
        sdkSessionId: conversation,
      };
    },

    async explain({ question, ...call }) {
      const { session } = call;
      const ideas = question.ideaIds.map((ideaId) => ideaOf(session, ideaId));
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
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
        ...stepBase(call),
      });
      return {
        explanation: reply.explanation,
        writtenIn,
        quote: reply.quote,
        newGlossaryTerms: markedWrittenIn(reply.newGlossaryTerms ?? [], writtenIn),
        sdkSessionId: conversation,
      };
    },

    async answerSideQuestion({ question, openQuestions, ...call }) {
      const { session } = call;
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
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
        ...stepBase(call),
      });
      const { newGlossaryTerms, ...sideAnswer } = reply;
      return {
        sideAnswer: { ...sideAnswer, writtenIn },
        newGlossaryTerms: markedWrittenIn(newGlossaryTerms ?? [], writtenIn),
        sdkSessionId: conversation,
      };
    },

    async summarize({ grill, ...call }) {
      const { session } = call;
      const finished = grill.stage === "finished";
      const ideas = session.ideas.map((idea) => ({ idea, status: ideaStandingOf(grill, idea.id).status }));
      const ideaIds = session.ideas.map(({ id }) => id);
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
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
        ...stepBase(call),
        checkReply: (reply) => takeawaysProblem(reply, ideaIds),
      });
      return {
        summary: {
          overview: reply.overview,
          takeaways: ideaIds.flatMap((ideaId) => reply.takeaways.filter((takeaway) => takeaway.ideaId === ideaId)),
          writtenIn,
        },
        sdkSessionId: conversation,
      };
    },
  };
}

function questionLine(question: Question): string {
  return `Question (${levelLabel(question.level)}): ${question.text}`;
}

// Every closed Question on the idea so far, oldest first, with the learner's Answer (a choice Question's: the options
// picked) and the idea's Verdict as counted.
function askedBeforeLines(ideaId: string, rounds: readonly Round[]): string[] {
  return rounds.flatMap(({ questions }) =>
    questions.flatMap((question) => {
      const verdict = question.verdicts?.find((judged) => judged.ideaId === ideaId)?.verdict;
      if (verdict === undefined) return [];
      const asked = `Asked before on ${ideaId}: "${oneLine(question.text)}".`;
      const counted = countedVerdict(verdict, question);
      if (isChoiceQuestion(question) && question.picked !== undefined) {
        const picked = optionsAt(question, question.picked).map((option) => `"${oneLine(option)}"`);
        return [`${asked} Picked: ${picked.join(", ")} (${counted}).`];
      }
      const answer = question.answer === undefined ? "I don't know" : oneLine(question.answer);
      return [`${asked} Answer: "${answer}" (${counted}).`];
    }),
  );
}

function levelLabel(level: Level): string {
  return `${levelNames[level]}, level ${level}`;
}

// The formats a build-Round slot may take, under its Level line.
function formatLine(formats: readonly QuestionFormat[]): string {
  return formats.length === 1 ? `Format: ${orList(formats)}.` : `Format: ${orList(formats)}, whichever fits.`;
}

// How to write choice Questions, when any slot may take one: what each Level asks as options, the options, the right
// ones, the explanation and quote, and variety across a Round of three or more.
function choiceLines(slots: readonly SlotFormats[]): string[] {
  return [
    "Formats: open, the learner writes the answer; single, the learner picks the one correct option; multiple, the learner picks every correct option.",
    "A single or multiple question keeps its level as options: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw.",
    "Give it 3 to 5 options, in choices. Every wrong option is a plausible mistake, one a learner who half-knows the idea would make.",
    "Every option has the same number of words and about the same number of characters, with no clue in the wording; the app shuffles the order.",
    "single has exactly one correct option; multiple has at least two correct options and at least one wrong one. correctIndexes count from 0.",
    "Give it an explanation (why the correct options are right and the others wrong) and a quote: the shortest passage from the documents that settles it, quoted exactly with its location.",
    ...(needsVariety(slots) ? ["Use at least two different formats across the round."] : []),
  ];
}

// A Question as the Round keeps it: a choice Question's parts only with a choice format, where the Round checks have
// held it to every one.
function writtenQuestion(question: WrittenReply): WrittenQuestion {
  if (!isChoiceFormat(question.format)) return { text: question.text };
  return { text: question.text, choice: choicePartsSchema.parse(question) };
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
