// The Learn Tutor: one method per step, in Learn's own Claude conversation with the Learn instruction file. Each new
// conversation starts with `/teach `, which loads the teach skill (it can't be listed in the SDK's skills).
import { ideaStandingOf } from "../../shared/grillLimits";
import {
  maxChartPoints,
  maxChartSeries,
  maxDiagramSteps,
  maxTableColumns,
  maxTableRows,
  type GlossaryTerm,
  type GrillProgress,
  type KeyIdea,
  type Language,
  type Lesson,
  type LessonContent,
  type QuizQuestion,
  type SideQuestion,
} from "../../shared/schemas";
import {
  lessonVisualsProblem,
  visualWordLimits,
  withoutBadVisuals,
  type DocumentTexts,
  type LessonWithVisuals,
} from "../../shared/visualChecks";
import { countWords } from "../../shared/words";
import { learnInstructions } from "./instructions";
import {
  conversationRequest,
  createModeSteps,
  directionsNews,
  type ConversationCall,
  type ModeSetup,
  type ModeSteps,
} from "./modeSteps";
import { directionsLine, freshContext, glossaryLine, ideaLine, notesLines, oneLine } from "./promptLines";
import {
  lessonReplySchema,
  lessonRewriteReplySchema,
  reviewLessonReplySchema,
  reviewLessonRewriteReplySchema,
  sideQuestionReplySchema,
  type LessonReply,
  type LessonRewriteReply,
  type ReviewLessonReply,
} from "./replySchemas";
import type { CallSettings, ClaudeRunner } from "./runner";
import { callStep, markedWrittenIn, type StepCall } from "./stepCaller";

export type LearnSideAnswer = {
  // With the Language it was written in.
  sideAnswer: Omit<SideQuestion, "question" | "simpler" | "translations">;
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
};

export type LessonWritten = {
  content: LessonContent;
  // In Claude's order: the app shuffles the choices when it saves the Lesson.
  quiz: QuizQuestion[];
  // The Language the Lesson was written in.
  writtenIn: Language;
  // Terms Claude used that the glossary may not have yet, for the command to merge in.
  newGlossaryTerms: GlossaryTerm[];
  sdkSessionId: string;
  // The Visual checks dropped Visuals Claude wrote, which its conversation has seen.
  visualsDropped: boolean;
};

// A Lesson step's call carries each Document's text, which the Visual checks hold its Visuals' numbers to.
type LessonCall = ConversationCall & { documentTexts: DocumentTexts };

// The Briefing, looking up added ideas, Simplify and Compact, in Learn's conversation, plus Learn's own steps.
export type LearnTutor = ModeSteps & {
  // The Lesson on one Key idea, building on the Lessons written so far, taught where Grill found the learner weak.
  writeLesson(
    call: LessonCall & {
      idea: KeyIdea;
      lessonNumber: number;
      lessonsDone: readonly Lesson[];
      grill: GrillProgress | null;
      // Written again from the documents: the last version had mistakes.
      regenerate?: boolean;
    },
  ): Promise<LessonWritten>;
  // A Review lesson connecting a group of ideas the learner has had Lessons on: Review lesson `number` of `of`.
  writeReviewLesson(
    call: LessonCall & {
      ideas: readonly KeyIdea[];
      lessonNumber: number;
      number: number;
      of: number;
      regenerate?: boolean;
    },
  ): Promise<LessonWritten>;
  // A Lesson or Review lesson rewritten with a Side question's answer worked in, the sections carrying it marked, and
  // a new Quiz. `reviewPlace` is a Review lesson's place among the planned ones.
  rewriteLesson(
    call: LessonCall & { lesson: Lesson; asked: SideQuestion; reviewPlace?: { number: number; of: number } },
  ): Promise<LessonWritten>;
  // An answer from the Documents, given in full: the Quiz is practice, so there is no answer to keep back. `lesson` is
  // the open one, as the learner sees it: the Notes pinned to its ideas apply, with the unpinned ones.
  answerSideQuestion(call: ConversationCall & { question: string; lesson?: Lesson }): Promise<LearnSideAnswer>;
};

const learnSetup: ModeSetup = { mode: "learn", modeInstructions: learnInstructions, newConversationCommand: "/teach " };

// The Settings and `quizLength` are read as each call is made.
export function createLearnTutor(runner: ClaudeRunner, settings: CallSettings, quizLength: () => number): LearnTutor {
  // What every Learn step sends besides its own prompt, context and checks.
  const stepBase = (call: ConversationCall) => ({
    ...conversationRequest(learnSetup, settings, call),
    fileNames: call.session.files.map(({ name }) => name),
    freshContext: freshContext(call.session),
    directionsChanged: directionsNews(call),
    newConversationCommand: learnSetup.newConversationCommand,
  });
  // Every Lesson step: the Visual checks join its soft check, and each Visual still breaking them after the one retry
  // is dropped from what it wrote.
  const lessonStep = async <S extends "lesson" | "reviewLesson", R extends LessonReply>(
    documentTexts: DocumentTexts,
    call: StepCall<S, R>,
  ): Promise<LessonWritten> => {
    const { reply, sdkSessionId, writtenIn } = await callStep(runner, {
      ...call,
      softCheckReply: (written) =>
        everyProblem(call.softCheckReply?.(written) ?? null, lessonVisualsProblem(written, documentTexts)),
    });
    return lessonWritten(reply, writtenIn, sdkSessionId, documentTexts);
  };
  return {
    ...createModeSteps(runner, learnSetup, settings),

    async writeLesson({ idea, lessonNumber, lessonsDone, grill, regenerate = false, documentTexts, ...call }) {
      const { session } = call;
      const done = lessonsDone.filter(({ kind }) => kind === "idea");
      const questions = quizLength();
      return lessonStep(documentTexts, {
        step: "lesson",
        context: {
          lessonNumber,
          idea: { id: idea.id, title: idea.title, sources: idea.sources },
          lessonsDone: done.map(({ ideaIds, content }) => ({ ideaId: ideaIds[0] ?? "", title: content.title })),
        },
        prompt: [
          `Step: lesson for key idea ${idea.id}.`,
          directionsLine(session),
          "Key ideas:",
          ...session.ideas.map(ideaLine),
          `Lessons done so far: ${done.length === 0 ? "(none)" : done.map(({ ideaIds, content }) => `${ideaIds[0]} (${content.title})`).join("; ")}.`,
          grillStatusesLine(session.ideas, grill),
          `Teach ${idea.id}: ${idea.title}. ${idea.description}`,
          `Its source locations: ${JSON.stringify(idea.sources)}.`,
          quizLengthLine(questions),
          ...visualLines(),
          ...regenerateLines(regenerate),
          ...notesLines(session, [idea.id]),
          glossaryLine(session),
          "Return the lesson JSON.",
        ].join("\n"),
        replySchema: lessonReplySchema,
        ...stepBase(call),
        checkReply: quizProblem,
        softCheckReply: (written) => everyProblem(quizLengthProblem(written, questions), choiceWordsProblem(written)),
      });
    },

    async writeReviewLesson({ ideas, lessonNumber, number, of, regenerate = false, documentTexts, ...call }) {
      const { session } = call;
      const ideaIds = ideas.map(({ id }) => id);
      const questions = quizLength();
      return lessonStep(documentTexts, {
        step: "reviewLesson",
        context: {
          lessonNumber,
          reviewNumber: number,
          reviewCount: of,
          ideas: ideas.map(({ id, title }) => ({ id, title })),
        },
        prompt: [
          `Step: review lesson ${number} of ${of}.`,
          directionsLine(session),
          "The learner has done a lesson on each of these key ideas. Connect them:",
          ...ideas.map(ideaLine),
          "Each section connects 2 to 3 of these ideas (how they depend on, trade off against or build on each other) and lists their ids in ideaIds; together the sections cover every idea at least once.",
          "Every quiz question involves at least two of these ideas and lists them in ideaIds.",
          'referenceEntries: one line each on how the ideas fit together, for a "how it all fits together" sheet.',
          quizLengthLine(questions),
          ...visualLines(),
          ...regenerateLines(regenerate),
          ...notesLines(session, ideaIds),
          glossaryLine(session),
          "Return the review lesson JSON.",
        ].join("\n"),
        replySchema: reviewLessonReplySchema,
        ...stepBase(call),
        checkReply: (reply) => reviewProblem(reply, ideaIds) ?? quizProblem(reply),
        softCheckReply: (written) => everyProblem(quizLengthProblem(written, questions), choiceWordsProblem(written)),
      });
    },

    // Runs as the lesson or review lesson step, with their checks, plus the soft check that the point is marked.
    async rewriteLesson({ lesson, asked, reviewPlace, documentTexts, ...call }) {
      const { session } = call;
      const { ideaIds } = lesson;
      const questions = quizLength();
      const prompt = [
        `Step: rewrite lesson ${lesson.number} (${lesson.kind === "idea" ? `key idea ${ideaIds[0]}` : `a review lesson on ${ideaIds.join(", ")}`}).`,
        directionsLine(session),
        "The learner asked this and found your answer helpful:",
        `Question: ${oneLine(asked.question)}`,
        `Answer: ${oneLine(asked.answer)}`,
        ...(asked.simpler === undefined ? [] : [`Your simpler version of it: ${oneLine(asked.simpler)}`]),
        `The lesson as it stands: ${JSON.stringify(lesson.content)}`,
        "Rewrite the lesson with the answer's point worked in where it fits best: inside the section it belongs to, or a new section if none fits. Keep the rest as it is unless it must change to fit.",
        "Set addedFromQuestion: true on each section that now carries the point, and on no other section.",
        ...(lesson.kind === "review"
          ? [
              "Each section connects 2 to 3 of these ideas (how they depend on, trade off against or build on each other) and lists their ids in ideaIds; together the sections cover every idea at least once.",
              "Every quiz question involves at least two of these ideas and lists them in ideaIds.",
            ]
          : []),
        "Write a new quiz on the lesson, following the quiz rules; it need not cover the added point.",
        quizLengthLine(questions),
        ...visualLines(),
        ...notesLines(session, ideaIds),
        glossaryLine(session),
      ].join("\n");
      const common = {
        prompt,
        ...stepBase(call),
        softCheckReply: (written: LessonRewriteReply) =>
          everyProblem(unmarkedProblem(written), quizLengthProblem(written, questions), choiceWordsProblem(written)),
      };
      const ideas = ideaIds.map((ideaId) => session.ideas.find(({ id }) => id === ideaId));
      return lesson.kind === "idea"
        ? lessonStep(documentTexts, {
            ...common,
            step: "lesson",
            context: {
              lessonNumber: lesson.number,
              idea: { id: ideaIds[0] ?? "", title: ideas[0]?.title ?? "", sources: ideas[0]?.sources ?? [] },
              lessonsDone: [],
              addingAnswerTo: asked.question,
            },
            replySchema: lessonRewriteReplySchema,
            checkReply: quizProblem,
          })
        : lessonStep(documentTexts, {
            ...common,
            step: "reviewLesson",
            context: {
              lessonNumber: lesson.number,
              reviewNumber: reviewPlace?.number ?? 1,
              reviewCount: reviewPlace?.of ?? 1,
              ideas: ideaIds.map((id, index) => ({ id, title: ideas[index]?.title ?? id })),
              addingAnswerTo: asked.question,
            },
            replySchema: reviewLessonRewriteReplySchema,
            checkReply: (written) => reviewProblem(written, ideaIds) ?? quizProblem(written),
          });
    },

    async answerSideQuestion({ question, lesson, ...call }) {
      const { session } = call;
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
        step: "sideQuestion",
        context: { question, openQuestions: [] },
        prompt: [
          "Step: side question.",
          ...visualsShownLines(lesson),
          `The learner asks: ${question}`,
          "Answer from the documents in plain words, with the location you took it from, and set isHint to false.",
          ...notesLines(session, lesson?.ideaIds ?? []),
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
  };
}

// What every Lesson step gives back: the reply's content, with each Visual still breaking a rule after the one retry
// dropped (the soft check accepts the reply then), and its Quiz and new terms.
function lessonWritten(
  reply: LessonReply,
  writtenIn: Language,
  sdkSessionId: string,
  documentTexts: DocumentTexts,
): LessonWritten {
  const { quiz, newGlossaryTerms, ...content } = withoutBadVisuals(reply, documentTexts);
  const visualCount = ({ sections, example }: LessonWithVisuals) =>
    [...sections, example].filter(({ visual }) => visual !== undefined).length;
  return {
    content,
    quiz,
    writtenIn,
    newGlossaryTerms: markedWrittenIn(newGlossaryTerms ?? [], writtenIn),
    sdkSessionId,
    visualsDropped: visualCount(content) < visualCount(reply),
  };
}

// When and how to add a Visual (ADR 0007), in the lesson, review lesson and rewrite prompts: the kinds with their
// limits, the numbers rule, and the summary and sources every Visual carries.
function visualLines(): string[] {
  const words = visualWordLimits;
  return [
    "Visuals: give a section or the example a visual only where it makes the idea clearer than words can (a comparison, numbers that change or compare, a process or cycle), at most one each, shown after its text. Most sections need none.",
    `- table: columns (2 to ${maxTableColumns} header labels) and rows (1 to ${maxTableRows}, one cell per column); a cell is short text (at most ${words.cell} words), a number, $…$ maths or a glossary term.`,
    `- chart: chartKind line (numbers that change) or bar (quantities compared); xLabel and yLabel say what is measured, with units (at most ${words.chartLabel} words each); xValues (at most ${maxChartPoints}); series (1 to ${maxChartSeries}, each a name and one number per x value).`,
    `- diagram: steps in order (2 to ${maxDiagramSteps}, each a label of at most ${words.stepLabel} words and an optional note of at most ${words.stepNote}); loops: true when the last step leads back to the first. No branches.`,
    'Every number in a visual must be in a document it cites; for numbers you worked out from them, say how in workedOutFrom (e.g. "A = P(1 + r)^t, P = £1,000, r = 5%").',
    `Give each visual a summary (one sentence of at most ${words.summary} words on what it shows) and its sources.`,
  ];
}

// Learn's conversation saw every Visual Claude wrote for the open Lesson, the dropped ones too: which the learner sees,
// by their summaries, so Ask Claude never speaks of one that wasn't shown.
function visualsShownLines(lesson: Lesson | undefined): string[] {
  if (lesson?.visualsDropped !== true) return [];
  const { sections, example } = lesson.content;
  const summaries = [...sections, example].flatMap(({ visual }) => (visual === undefined ? [] : [visual.summary]));
  if (summaries.length === 0) {
    return [
      `None of the visuals you wrote for lesson ${lesson.number} passed the app's checks: the learner sees none of them.`,
    ];
  }
  return [
    `Of the visuals you wrote for lesson ${lesson.number}, the learner sees only these, by their summaries: ${summaries.map((summary) => `"${oneLine(summary)}"`).join("; ")} The others failed the app's checks and weren't shown.`,
  ];
}

// Asked for on Regenerate (guide §3.6), which also runs in a fresh conversation.
function regenerateLines(regenerate: boolean): string[] {
  return regenerate
    ? [
        "The learner asked for this lesson to be written again: the last version had mistakes. Write it afresh from the documents, checking every claim against the page it cites.",
      ]
    : [];
}

// The learning records teach reads: where Grill found each idea, or that it hasn't questioned the learner yet.
function grillStatusesLine(ideas: readonly KeyIdea[], grill: GrillProgress | null): string {
  if (grill === null || grill.rounds.length === 0) return "Grill statuses: Grill hasn't questioned the learner yet.";
  return `Grill statuses: ${ideas.map(({ id }) => `${id} ${ideaStandingOf(grill, id).status}`).join(", ")}.`;
}

// Guide §3.6 quiz check (hard): every correct index is a choice, once; single has exactly one, multiple two or more.
function quizProblem(reply: Pick<LessonReply, "quiz">): string | null {
  for (const [index, { kind, choices, correctIndexes }] of reply.quiz.entries()) {
    const which = `quiz question ${index + 1}`;
    if (new Set(correctIndexes).size !== correctIndexes.length) return `${which} lists a correct index twice.`;
    if (correctIndexes.some((correct) => correct >= choices.length)) {
      return `${which} has a correct index past its ${choices.length} choices (they count from 0).`;
    }
    if (kind === "single" && correctIndexes.length !== 1) {
      return `${which} is single, so it needs exactly one correct choice (got ${correctIndexes.length}).`;
    }
    if (kind === "multiple" && correctIndexes.length < 2) {
      return `${which} is multiple, so it needs at least two correct choices (got ${correctIndexes.length}).`;
    }
  }
  return null;
}

// Guide §3.6 review check (hard): every idea named is one of the group; each section connects 2 to 3 of them (all of
// them, for a group smaller than 2); together the sections cover every idea; every quiz question involves two or more.
function reviewProblem(reply: ReviewLessonReply, ideaIds: readonly string[]): string | null {
  const least = Math.min(2, ideaIds.length);
  const named = [
    ...reply.sections.flatMap((section) => section.ideaIds),
    ...reply.quiz.flatMap((item) => item.ideaIds),
  ];
  const strangers = [...new Set(named.filter((id) => !ideaIds.includes(id)))];
  if (strangers.length > 0) return `${strangers.join(", ")} isn't one of this review's ideas (${ideaIds.join(", ")}).`;
  for (const [index, section] of reply.sections.entries()) {
    const connects = new Set(section.ideaIds).size;
    if (connects < least || connects > 3) {
      return `section ${index + 1} connects ${connects} idea${connects === 1 ? "" : "s"}: each section connects 2 to 3 of them.`;
    }
  }
  const covered = new Set(reply.sections.flatMap((section) => section.ideaIds));
  const missing = ideaIds.filter((id) => !covered.has(id));
  if (missing.length > 0) return `no section covers ${missing.join(", ")}: cover every idea at least once.`;
  for (const [index, item] of reply.quiz.entries()) {
    if (new Set(item.ideaIds).size < least) {
      return `quiz question ${index + 1} involves one idea: every quiz question involves at least two.`;
    }
  }
  return null;
}

// "Add to this lesson" (soft): the learner should see where the answer's point went.
function unmarkedProblem(reply: { sections: readonly { addedFromQuestion?: boolean }[] }): string | null {
  if (reply.sections.some(({ addedFromQuestion }) => addedFromQuestion === true)) return null;
  return "no section has addedFromQuestion: true; set it on each section that now carries the answer's point.";
}

// The Quiz length Setting, in the lesson, review lesson and rewrite prompts.
function quizLengthLine(questions: number): string {
  return `Write exactly ${questions} quiz ${questions === 1 ? "question" : "questions"}.`;
}

// Quiz length check (soft): a Lesson never fails over its count, so a wrong one is asked for once, then kept.
function quizLengthProblem(reply: Pick<LessonReply, "quiz">, questions: number): string | null {
  const count = reply.quiz.length;
  if (count === questions) return null;
  return `the quiz has ${count} ${count === 1 ? "question" : "questions"}: write exactly ${questions}.`;
}

// Guide §3.6 word-count check (soft): choices of unequal length give the answer away. A Han character is a word.
function choiceWordsProblem(reply: Pick<LessonReply, "quiz">): string | null {
  for (const [index, { choices }] of reply.quiz.entries()) {
    const words = choices.map(countWords);
    if (new Set(words).size > 1) {
      return `quiz question ${index + 1} has choices of ${words.join(", ")} words: give every choice the same number of words.`;
    }
  }
  return null;
}

// The soft checks' problems together, so the one retry names each: a Visual it doesn't name would be dropped unasked.
function everyProblem(...problems: (string | null)[]): string | null {
  const found = problems.filter((problem) => problem !== null);
  return found.length === 0 ? null : found.join(" ");
}
