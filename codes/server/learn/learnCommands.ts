// Learn's command handlers. Each reads the records, checks what Learn allows, says what Claude is doing, calls the
// Learn Tutor and saves the result.
import { planReviewLessons } from "../../shared/lessonProgress";
import type {
  KeyIdea,
  Language,
  LearnCommand,
  LearnProgress,
  LearnSimplifyTarget,
  Lesson,
  Session,
} from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import type { LearnTutor } from "../claude/learnTutor";
import { LearnRuleError, RetryWithCommandError } from "../errors";
import { lookUpAddedIdeas, writeBriefing } from "../sessions/briefing";
import type { CommandContext, CommandHandler } from "../sessions/service";
import type { SessionStore } from "../sessions/store";
import {
  applyLearnEvent,
  ideaToTeach,
  lessonToRewrite,
  newLesson,
  nextLessonNumber,
  reviewGroupToWrite,
} from "./rules";

// `language` is read when each busy message is shown.
export function createLearnCommands(
  store: SessionStore,
  tutor: LearnTutor,
  language: () => Language,
): CommandHandler<LearnCommand> {
  const busy = () => stringsFor(language()).server.busy;
  // Claude writes the Lesson on the idea, and Learn keeps it with its Quiz shuffled.
  async function writeIdeaLesson(
    sessionId: string,
    session: Session,
    learn: LearnProgress,
    idea: KeyIdea,
    context: CommandContext,
  ): Promise<void> {
    context.setBusy(busy().writingLesson);
    const written = await tutor.writeLesson({
      session,
      sessionFolder: store.sessionFolder(sessionId),
      signal: context.signal,
      sdkSessionId: learn.sdkSessionId,
      idea,
      lessonNumber: nextLessonNumber(learn),
      lessonsDone: learn.lessons,
      grill: await store.readGrill(sessionId),
    });
    const lesson = newLesson(learn, "idea", [idea.id], written.content, written.quiz, new Date().toISOString());
    const progress = applyLearnEvent(learn, session.ideas, { type: "lessonWritten", lesson });
    await store.write({ ...session, glossary: written.glossary });
    await store.writeLearn(sessionId, { ...progress, sdkSessionId: written.sdkSessionId });
  }

  return async (sessionId, command, context) => {
    switch (command.type) {
      case "learnStart": {
        // Already started (a second tab, or a Retry racing the first start): nothing to do.
        if ((await store.readLearn(sessionId)) !== null) return;
        const session = await store.read(sessionId);
        const atBriefing: LearnProgress = { stage: "briefing", lessons: [], sideQuestions: [] };
        // Grill wrote the Briefing: Learn opens at it with no Claude call, and its first call starts its conversation.
        if (session.briefing !== undefined) {
          await store.writeLearn(sessionId, atBriefing);
          return;
        }
        const sdkSessionId = await writeBriefing(store, tutor, sessionId, session, context, language);
        await store.writeLearn(sessionId, { ...atBriefing, sdkSessionId });
        return;
      }

      case "learnAcceptBriefing": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("The Briefing isn't written yet.");
        if (learn.stage !== "briefing") throw new LearnRuleError("Learn has already gone past its Briefing.");
        const session = await store.read(sessionId);
        // Checked before any call, so an idea the rules refuse never costs one.
        ideaToTeach(learn, session.ideas, null, command.ideaId);
        const looked = await lookUpAddedIdeas(store, tutor, sessionId, session, learn.sdkSessionId, context, language);
        const progress = { ...learn, sdkSessionId: looked.sdkSessionId };
        // Learn stays at the Briefing so the learner can keep or remove what wasn't found.
        if (!looked.allFound) {
          await store.writeLearn(sessionId, progress);
          return;
        }
        // Past its Briefing, Learn locks the Key ideas; that is saved first, so Retry writes only the Lesson.
        const active = applyLearnEvent(progress, session.ideas, { type: "briefingAccepted" });
        await store.writeLearn(sessionId, active);
        const idea = ideaToTeach(active, looked.session.ideas, await store.readGrill(sessionId), command.ideaId);
        try {
          await writeIdeaLesson(sessionId, looked.session, active, idea, context);
        } catch (error) {
          throw new RetryWithCommandError({ type: "openLesson", ideaId: idea.id }, error);
        }
        return;
      }

      // Checked here, with no Claude call. The answer is kept as practice: Grill's Statuses never change.
      case "answerQuiz": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        const session = await store.read(sessionId);
        const { lessonNumber, questionIndex, chosenIndexes } = command;
        await store.writeLearn(
          sessionId,
          applyLearnEvent(learn, session.ideas, { type: "quizAnswered", lessonNumber, questionIndex, chosenIndexes }),
        );
        return;
      }

      case "openReviewLesson": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        if (learn.stage !== "active") throw new LearnRuleError("Start learning from the Briefing first.");
        const session = await store.read(sessionId);
        const group = reviewGroupToWrite(learn, session.ideas);
        context.setBusy(busy().writingReviewLesson);
        const lessonNumber = nextLessonNumber(learn);
        const written = await tutor.writeReviewLesson({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: learn.sdkSessionId,
          ideas: group.ideaIds.map((ideaId) => session.ideas.find(({ id }) => id === ideaId) as KeyIdea),
          lessonNumber,
          number: group.number,
          of: group.of,
        });
        const lesson = newLesson(
          learn,
          "review",
          group.ideaIds,
          written.content,
          written.quiz,
          new Date().toISOString(),
        );
        const progress = applyLearnEvent(learn, session.ideas, { type: "lessonWritten", lesson });
        await store.write({ ...session, glossary: written.glossary });
        await store.writeLearn(sessionId, { ...progress, sdkSessionId: written.sdkSessionId });
        return;
      }

      // In Learn's own conversation, which holds the Lesson and the answer: the point is worked in and marked, and the
      // Quiz is written anew.
      case "addAnswerToLesson": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        const lesson = lessonToRewrite(learn, command.lessonNumber);
        const asked = learn.sideQuestions[command.sideQuestionIndex];
        if (asked === undefined) throw new LearnRuleError("There is no such Side question.");
        const session = await store.read(sessionId);
        context.setBusy(busy().rewritingLessonWithAnswer);
        const written = await tutor.rewriteLesson({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: learn.sdkSessionId,
          lesson,
          asked,
          ...(lesson.kind === "review" ? { reviewPlace: reviewPlace(learn, session.ideas, lesson) } : {}),
        });
        const progress = applyLearnEvent(learn, session.ideas, {
          type: "lessonRewritten",
          lessonNumber: lesson.number,
          content: written.content,
          quiz: written.quiz,
        });
        await store.write({ ...session, glossary: written.glossary });
        await store.writeLearn(sessionId, { ...progress, sdkSessionId: written.sdkSessionId });
        return;
      }

      // The last version had mistakes: Claude writes it afresh in a new conversation (no memory of the old one), with
      // the Notes. Learn carries on in that conversation, and the old one's transcript goes.
      case "regenerateLesson": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        const old = lessonToRewrite(learn, command.lessonNumber);
        const session = await store.read(sessionId);
        const call = {
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          // A fresh conversation: `/teach ` and the Session's context come first.
          sdkSessionId: undefined,
          lessonNumber: old.number,
          regenerate: true,
        };
        context.setBusy(busy().writingLessonAgain);
        const written =
          old.kind === "idea"
            ? await tutor.writeLesson({
                ...call,
                idea: ideaOf(session, old.ideaIds[0] ?? ""),
                // Left out: this Lesson is the one written again.
                lessonsDone: learn.lessons.filter(({ number }) => number !== old.number),
                grill: await store.readGrill(sessionId),
              })
            : await tutor.writeReviewLesson({
                ...call,
                ideas: old.ideaIds.map((ideaId) => ideaOf(session, ideaId)),
                ...reviewPlace(learn, session.ideas, old),
              });
        const progress = applyLearnEvent(learn, session.ideas, {
          type: "lessonRewritten",
          lessonNumber: old.number,
          content: written.content,
          quiz: written.quiz,
        });
        await store.write({ ...session, glossary: written.glossary });
        await store.writeLearn(sessionId, { ...progress, sdkSessionId: written.sdkSessionId });
        if (learn.sdkSessionId !== undefined && learn.sdkSessionId !== written.sdkSessionId) {
          await store.deleteTranscript(sessionId, learn.sdkSessionId);
        }
        return;
      }

      case "openLesson": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        if (learn.stage === "briefing") throw new LearnRuleError("Start learning from the Briefing first.");
        const session = await store.read(sessionId);
        const idea = ideaToTeach(learn, session.ideas, await store.readGrill(sessionId), command.ideaId);
        await writeIdeaLesson(sessionId, session, learn, idea, context);
        return;
      }

      // Answered beside the Lessons: no Lesson or Quiz changes.
      case "learnSideQuestion": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        const question = command.question.trim();
        if (question === "") throw new LearnRuleError("Write a question first.");
        // The Lesson open when asked: the Notes pinned to its ideas apply.
        const open = learn.lessons.find(({ number }) => number === command.lessonNumber);
        if (command.lessonNumber !== undefined && open === undefined) {
          throw new LearnRuleError(`There is no lesson ${command.lessonNumber}.`);
        }
        const session = await store.read(sessionId);
        context.setBusy(busy().askingClaude);
        const answered = await tutor.answerSideQuestion({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: learn.sdkSessionId,
          question,
          ideaIds: open?.ideaIds ?? [],
        });
        await store.write({ ...session, glossary: answered.glossary });
        await store.writeLearn(sessionId, {
          ...learn,
          sideQuestions: [...learn.sideQuestions, { question, ...answered.sideAnswer }],
          sdkSessionId: answered.sdkSessionId,
        });
        return;
      }

      case "learnCompact": {
        const learn = await store.readLearn(sessionId);
        if (learn?.sdkSessionId === undefined) {
          throw new LearnRuleError("Learn has no Claude conversation to compact yet.");
        }
        const session = await store.read(sessionId);
        context.setBusy(busy().compactingLearn);
        const compacted = await tutor.compact({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: learn.sdkSessionId,
        });
        await store.writeLearn(sessionId, { ...learn, sdkSessionId: compacted.sdkSessionId });
        return;
      }

      // Back to the saved Briefing with no Claude call: the service has cancelled Learn's other commands already.
      // Grill, the Key ideas, the glossary and the Notes stay as they are.
      case "learnStartOver": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        // Deleted first, so a Start over that fails is retried whole and never leaves a transcript behind.
        if (learn.sdkSessionId !== undefined) await store.deleteTranscript(sessionId, learn.sdkSessionId);
        await store.deleteLearnFolder(sessionId);
        await store.writeLearn(sessionId, { stage: "briefing", lessons: [], sideQuestions: [] });
        return;
      }

      // Only the panel empties: Claude's conversation still holds the answers until a Compact.
      case "learnClearSideQuestions": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        await store.writeLearn(sessionId, { ...learn, sideQuestions: [] });
        return;
      }

      // "Say that again, simpler": the simpler version is kept on the text it restates.
      case "learnSimplify": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        const session = await store.read(sessionId);
        const { target } = command;
        const text = textToSimplify(session, learn, target);
        context.setBusy(busy().simplifying);
        const simplified = await tutor.simplify({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: learn.sdkSessionId,
          text,
        });
        // Learn's first kept conversation must start with /teach, which can't share a prompt with /wait-what: with
        // no conversation of Learn's yet (Grill wrote the Briefing), this one is a one-off, forgotten at once.
        let progress = learn;
        if (learn.sdkSessionId === undefined) await store.deleteTranscript(sessionId, simplified.sdkSessionId);
        else progress = { ...learn, sdkSessionId: simplified.sdkSessionId };
        switch (target.kind) {
          // `text` is the Briefing summary, shared with Grill.
          case "briefing":
            await store.write({ ...session, briefing: { summary: text, simplerSummary: simplified.simpler } });
            break;
          case "sideAnswer":
            progress = {
              ...progress,
              sideQuestions: progress.sideQuestions.map((asked, index) =>
                index === target.sideQuestionIndex ? { ...asked, simpler: simplified.simpler } : asked,
              ),
            };
            break;
        }
        await store.writeLearn(sessionId, progress);
        return;
      }
    }
  };
}

// A Review lesson's place among the planned ones ("review lesson k of n").
function reviewPlace(learn: LearnProgress, ideas: readonly KeyIdea[], review: Lesson): { number: number; of: number } {
  const plan = planReviewLessons(ideas);
  const index = plan.findIndex((group) => group.join(" ") === review.ideaIds.join(" "));
  return { number: index + 1, of: plan.length };
}

function ideaOf(session: Session, ideaId: string): KeyIdea {
  const idea = session.ideas.find(({ id }) => id === ideaId);
  if (idea === undefined) throw new LearnRuleError(`There is no key idea ${ideaId}.`);
  return idea;
}

// The text "Say that again, simpler" restates, or a rule error before any Claude call.
function textToSimplify(session: Session, learn: LearnProgress, target: LearnSimplifyTarget): string {
  switch (target.kind) {
    case "briefing":
      if (session.briefing === undefined) throw new LearnRuleError("The Briefing isn't written yet.");
      return session.briefing.summary;
    case "sideAnswer": {
      const asked = learn.sideQuestions[target.sideQuestionIndex];
      if (asked === undefined) throw new LearnRuleError("There is no such Side question.");
      return asked.answer;
    }
  }
}
