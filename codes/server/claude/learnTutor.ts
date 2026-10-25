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
import { directionsLine, freshContext, glossaryLine, ideaLine } from "./promptLines";
import { lessonReplySchema, sideQuestionReplySchema, type LessonReply } from "./replySchemas";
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
    },
  ): Promise<LessonWritten>;
  // An answer from the Documents, given in full: the Quiz is practice, so there is no answer to keep back.
  answerSideQuestion(call: ConversationCall & { question: string }): Promise<LearnSideAnswer>;
};

const setup = { mode: "learn", instructions: learnInstructions, newConversationCommand: "/teach " } as const;

export function createLearnTutor(runner: ClaudeRunner): LearnTutor {
  return {
    ...createModeSteps(runner, setup),

    async writeLesson({ session, sessionFolder, sdkSessionId, signal, idea, lessonNumber, lessonsDone, grill }) {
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

    async answerSideQuestion({ session, sessionFolder, sdkSessionId, signal, question }) {
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "sideQuestion",
        context: { question, openQuestions: [] },
        prompt: [
          "Step: side question.",
          `The learner asks: ${question}`,
          "Answer from the documents in plain words, with the location you took it from, and set isHint to false.",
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
