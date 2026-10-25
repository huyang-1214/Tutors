// The Learn Tutor: one method per step, in Learn's own Claude conversation with the Learn instruction file. Each new
// conversation starts with `/teach `, which loads the teach skill (it can't be listed in the SDK's skills).
import { ideaStandingOf } from "../../shared/grillLimits";
import type {
  GlossaryTerm,
  GrillProgress,
  KeyIdea,
  Lesson,
  LessonContent,
  QuizQuestion,
  SideQuestion,
} from "../../shared/schemas";
import { learnInstructions } from "./instructions";
import { createModeSteps, type ConversationCall, type ModeSteps } from "./modeSteps";
import { directionsLine, freshContext, glossaryLine, ideaLine, notesLines } from "./promptLines";
import {
  lessonReplySchema,
  reviewLessonReplySchema,
  sideQuestionReplySchema,
  type LessonReply,
  type ReviewLessonReply,
} from "./replySchemas";
import type { ClaudeRunner } from "./runner";
import { callStep, mergeGlossary } from "./stepCaller";

export type LearnSideAnswer = {
  sideAnswer: Omit<SideQuestion, "question" | "simpler">;
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type LessonWritten = {
  content: LessonContent;
  // In Claude's order: the app shuffles the choices when it saves the Lesson.
  quiz: QuizQuestion[];
  // The Session glossary with any new terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

// The Briefing, looking up added ideas, Simplify and Compact, in Learn's conversation, plus Learn's own steps.
export type LearnTutor = ModeSteps & {
  // The Lesson on one Key idea, building on the Lessons written so far, taught where Grill found the learner weak.
  writeLesson(
    call: ConversationCall & {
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
    call: ConversationCall & {
      ideas: readonly KeyIdea[];
      lessonNumber: number;
      number: number;
      of: number;
      regenerate?: boolean;
    },
  ): Promise<LessonWritten>;
  // An answer from the Documents, given in full: the Quiz is practice, so there is no answer to keep back.
  // `ideaIds` are the open Lesson's: the Notes pinned to them apply, with the unpinned ones.
  answerSideQuestion(
    call: ConversationCall & { question: string; ideaIds: readonly string[] },
  ): Promise<LearnSideAnswer>;
};

const setup = { mode: "learn", instructions: learnInstructions, newConversationCommand: "/teach " } as const;

export function createLearnTutor(runner: ClaudeRunner): LearnTutor {
  return {
    ...createModeSteps(runner, setup),

    async writeLesson({
      session,
      sessionFolder,
      sdkSessionId,
      signal,
      idea,
      lessonNumber,
      lessonsDone,
      grill,
      regenerate = false,
    }) {
      const done = lessonsDone.filter(({ kind }) => kind === "idea");
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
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
          ...regenerateLines(regenerate),
          ...notesLines(session, [idea.id]),
          glossaryLine(session),
          "Return the lesson JSON.",
        ].join("\n"),
        replySchema: lessonReplySchema,
        fileNames: session.files.map(({ name }) => name),
        checkReply: quizProblem,
        softCheckReply: choiceWordsProblem,
        ...setup,
        sessionFolder,
        model: session.model,
        sdkSessionId,
        signal,
        freshContext: freshContext(session),
      });
      const { quiz, newGlossaryTerms, ...content } = reply;
      return {
        content,
        quiz,
        glossary: mergeGlossary(session.glossary, newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async writeReviewLesson({
      session,
      sessionFolder,
      sdkSessionId,
      signal,
      ideas,
      lessonNumber,
      number,
      of,
      regenerate = false,
    }) {
      const ideaIds = ideas.map(({ id }) => id);
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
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
          ...regenerateLines(regenerate),
          ...notesLines(session, ideaIds),
          glossaryLine(session),
          "Return the review lesson JSON.",
        ].join("\n"),
        replySchema: reviewLessonReplySchema,
        fileNames: session.files.map(({ name }) => name),
        checkReply: (reply) => reviewProblem(reply, ideaIds) ?? quizProblem(reply),
        softCheckReply: choiceWordsProblem,
        ...setup,
        sessionFolder,
        model: session.model,
        sdkSessionId,
        signal,
        freshContext: freshContext(session),
      });
      const { quiz, newGlossaryTerms, ...content } = reply;
      return {
        content,
        quiz,
        glossary: mergeGlossary(session.glossary, newGlossaryTerms ?? []),
        sdkSessionId: conversation,
      };
    },

    async answerSideQuestion({ session, sessionFolder, sdkSessionId, signal, question, ideaIds }) {
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "sideQuestion",
        context: { question, openQuestions: [] },
        prompt: [
          "Step: side question.",
          `The learner asks: ${question}`,
          "Answer from the documents in plain words, with the location you took it from, and set isHint to false.",
          ...notesLines(session, ideaIds),
          glossaryLine(session),
        ].join("\n"),
        replySchema: sideQuestionReplySchema,
        fileNames: session.files.map(({ name }) => name),
        ...setup,
        sessionFolder,
        model: session.model,
        sdkSessionId,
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
  };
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

// Guide §3.6 word-count check (soft): choices of unequal length give the answer away.
function choiceWordsProblem(reply: Pick<LessonReply, "quiz">): string | null {
  for (const [index, { choices }] of reply.quiz.entries()) {
    const words = choices.map((choice) => choice.trim().split(/\s+/).length);
    if (new Set(words).size > 1) {
      return `quiz question ${index + 1} has choices of ${words.join(", ")} words: give every choice the same number of words`;
    }
  }
  return null;
}
