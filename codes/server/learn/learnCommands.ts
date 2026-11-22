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
import { withAdditionIn } from "../../shared/translationAdditions";
import { overlayLearn, overlaySession } from "../../shared/translations";
import type { LearnTutor } from "../claude/learnTutor";
import { FilesNotWrittenError, LearnRuleError, RetryWithCommandError } from "../errors";
import { glossaryWith, lookUpAddedIdeas, withSimplerSummary, writeBriefing } from "../sessions/briefing";
import { conversationAfter, conversationOf } from "../sessions/conversation";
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
  // The records as the learner sees them in the current Language: Claude's prompts are built from these, while every
  // save goes to the originals. Text Claude adds goes on the version in the Language its call was made in (the
  // Tutor's `writtenIn`).
  const shown = (session: Session, learn: LearnProgress) => {
    const shownIn = language();
    return { session: overlaySession(session, shownIn), learn: overlayLearn(learn, shownIn) };
  };

  // Claude writes the Lesson on the idea, and Learn keeps it with its Quiz shuffled.
  async function writeIdeaLesson(
    sessionId: string,
    session: Session,
    learn: LearnProgress,
    idea: KeyIdea,
    context: CommandContext,
  ): Promise<void> {
    context.setBusy(busy().writingLesson);
    const seen = shown(session, learn);
    const written = await tutor.writeLesson({
      session: seen.session,
      sessionFolder: store.sessionFolder(sessionId),
      signal: context.signal,
      ...conversationOf(learn),
      idea: ideaOf(seen.session, idea.id),
      lessonNumber: nextLessonNumber(learn),
      lessonsDone: seen.learn.lessons,
      grill: await store.readGrill(sessionId),
      documentTexts: await store.readDocumentTexts(sessionId),
    });
    const lesson = newLesson(learn, "idea", [idea.id], written, new Date().toISOString());
    const progress = applyLearnEvent(learn, session.ideas, { type: "lessonWritten", lesson });
    await store.writeRecords(sessionId, {
      session: { ...session, glossary: glossaryWith(session.glossary, written.newGlossaryTerms) },
      learn: { ...progress, ...conversationAfter(session, written.sdkSessionId) },
    });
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
        const briefed = await writeBriefing(store, tutor, sessionId, session, context, language);
        await store.writeRecords(sessionId, {
          session: briefed.session,
          learn: { ...atBriefing, ...conversationAfter(session, briefed.sdkSessionId) },
        });
        return;
      }

      case "learnAcceptBriefing": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("The Briefing isn't written yet.");
        if (learn.stage !== "briefing") throw new LearnRuleError("Learn has already gone past its Briefing.");
        const session = await store.read(sessionId);
        // Checked before any call, so an idea the rules refuse never costs one.
        ideaToTeach(learn, session.ideas, null, command.ideaId);
        const looked = await lookUpAddedIdeas(store, tutor, sessionId, session, learn, context, language);
        const progress = { ...learn, ...looked.conversation };
        // Learn stays at the Briefing so the learner can keep or remove what wasn't found.
        if (!looked.allFound) {
          await store.writeRecords(sessionId, { session: looked.session, learn: progress });
          return;
        }
        // Past its Briefing, Learn locks the Key ideas; that is saved with what was looked up, before the Lesson is
        // written, so Retry writes only the Lesson.
        const active = applyLearnEvent(progress, session.ideas, { type: "briefingAccepted" });
        const idea = ideaToTeach(active, looked.session.ideas, await store.readGrill(sessionId), command.ideaId);
        const retryLesson = (error: unknown) =>
          new RetryWithCommandError({ type: "openLesson", ideaId: idea.id }, error);
        let saved: Session;
        try {
          saved = await store.writeRecords(sessionId, { session: looked.session, learn: active });
        } catch (error) {
          // Saved but not its files: Learn is past its Briefing, where opening the Lesson goes on, writing them too.
          if (error instanceof FilesNotWrittenError) throw retryLesson(error);
          throw error;
        }
        try {
          await writeIdeaLesson(sessionId, saved, active, idea, context);
        } catch (error) {
          // A Lesson saved but not its files: Retry only writes them.
          if (error instanceof FilesNotWrittenError) throw error;
          throw retryLesson(error);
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
        const seen = shown(session, learn);
        const written = await tutor.writeReviewLesson({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(learn),
          ideas: group.ideaIds.map((ideaId) => ideaOf(seen.session, ideaId)),
          lessonNumber,
          number: group.number,
          of: group.of,
          documentTexts: await store.readDocumentTexts(sessionId),
        });
        const lesson = newLesson(learn, "review", group.ideaIds, written, new Date().toISOString());
        const progress = applyLearnEvent(learn, session.ideas, { type: "lessonWritten", lesson });
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, written.newGlossaryTerms) },
          learn: { ...progress, ...conversationAfter(session, written.sdkSessionId) },
        });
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
        const seen = shown(session, learn);
        const written = await tutor.rewriteLesson({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(learn),
          // The Lesson and the answer as the learner sees them.
          lesson: lessonToRewrite(seen.learn, lesson.number),
          asked: seen.learn.sideQuestions[command.sideQuestionIndex] ?? asked,
          ...(lesson.kind === "review" ? { reviewPlace: reviewPlace(learn, session.ideas, lesson) } : {}),
          documentTexts: await store.readDocumentTexts(sessionId),
        });
        const progress = applyLearnEvent(learn, session.ideas, {
          type: "lessonRewritten",
          lessonNumber: lesson.number,
          content: written.content,
          quiz: written.quiz,
          writtenIn: written.writtenIn,
          visualsDropped: written.visualsDropped,
        });
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, written.newGlossaryTerms) },
          learn: { ...progress, ...conversationAfter(session, written.sdkSessionId) },
        });
        return;
      }

      // The last version had mistakes: Claude writes it afresh in a new conversation (no memory of the old one), with
      // the Notes. Learn carries on in that conversation, and the old one's transcript goes.
      case "regenerateLesson": {
        const learn = await store.readLearn(sessionId);
        if (learn === null) throw new LearnRuleError("Learn hasn't started yet.");
        const old = lessonToRewrite(learn, command.lessonNumber);
        const session = await store.read(sessionId);
        const seen = shown(session, learn);
        const call = {
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          // A fresh conversation: `/teach ` and the Session's context come first.
          sdkSessionId: undefined,
          lessonNumber: old.number,
          regenerate: true,
          documentTexts: await store.readDocumentTexts(sessionId),
        };
        context.setBusy(busy().writingLessonAgain);
        const written =
          old.kind === "idea"
            ? await tutor.writeLesson({
                ...call,
                idea: ideaOf(seen.session, old.ideaIds[0] ?? ""),
                // Left out: this Lesson is the one written again.
                lessonsDone: seen.learn.lessons.filter(({ number }) => number !== old.number),
                grill: await store.readGrill(sessionId),
              })
            : await tutor.writeReviewLesson({
                ...call,
                ideas: old.ideaIds.map((ideaId) => ideaOf(seen.session, ideaId)),
                ...reviewPlace(learn, session.ideas, old),
              });
        const progress = applyLearnEvent(learn, session.ideas, {
          type: "lessonRewritten",
          lessonNumber: old.number,
          content: written.content,
          quiz: written.quiz,
          writtenIn: written.writtenIn,
          visualsDropped: written.visualsDropped,
        });
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, written.newGlossaryTerms) },
          learn: { ...progress, ...conversationAfter(session, written.sdkSessionId) },
        });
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
        const seen = shown(session, learn);
        const answered = await tutor.answerSideQuestion({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(learn),
          question,
          lesson: seen.learn.lessons.find(({ number }) => number === command.lessonNumber),
        });
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, answered.newGlossaryTerms) },
          learn: {
            ...learn,
            sideQuestions: [...learn.sideQuestions, { question, ...answered.sideAnswer }],
            ...conversationAfter(session, answered.sdkSessionId),
          },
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
        // The text as the learner sees it is what is said again.
        const seen = shown(session, learn);
        const text = textToSimplify(seen.session, seen.learn, target);
        context.setBusy(busy().simplifying);
        const simplified = await tutor.simplify({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(learn),
          text,
        });
        // Learn's first kept conversation must start with /teach, which can't share a prompt with /wait-what: with
        // no conversation of Learn's yet (Grill wrote the Briefing), this one is a one-off, forgotten at once.
        let progress = learn;
        if (learn.sdkSessionId === undefined) await store.deleteTranscript(sessionId, simplified.sdkSessionId);
        else progress = { ...learn, ...conversationAfter(session, simplified.sdkSessionId) };
        let simplerSession: Session | undefined;
        switch (target.kind) {
          // The Briefing is shared with Grill.
          case "briefing":
            simplerSession = {
              ...session,
              briefing: withSimplerSummary(session, simplified.simpler, simplified.writtenIn),
            };
            break;
          case "sideAnswer":
            progress = {
              ...progress,
              sideQuestions: progress.sideQuestions.map((asked, index) =>
                index === target.sideQuestionIndex
                  ? withAdditionIn(
                      "sideQuestion",
                      asked,
                      { ...asked, simpler: simplified.simpler },
                      simplified.writtenIn,
                    )
                  : asked,
              ),
            };
            break;
        }
        await store.writeRecords(
          sessionId,
          simplerSession === undefined ? { learn: progress } : { session: simplerSession, learn: progress },
        );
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
