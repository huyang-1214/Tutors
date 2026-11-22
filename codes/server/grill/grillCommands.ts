// Grill's command handlers. Each reads the records, dry-runs the Grill rules, says what Claude is doing, calls the
// Tutor, applies the event and saves the result.
import { isChoiceQuestion, isQuestionClosed } from "../../shared/grillLimits";
import type { GrillCommand, GrillProgress, Language, Session, SimplifyTarget } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { grillWithAdditionsIn, withExplanationAsFeedback } from "../../shared/translationAdditions";
import { overlayGrill, overlaySession } from "../../shared/translations";
import type { GrillTutor } from "../claude/tutor";
import { FilesNotWrittenError, GrillRuleError, RetryWithCommandError } from "../errors";
import { glossaryWith, lookUpAddedIdeas, withSimplerSummary, writeBriefing } from "../sessions/briefing";
import { conversationAfter, conversationOf } from "../sessions/conversation";
import type { CommandContext, CommandHandler } from "../sessions/service";
import type { SessionStore } from "../sessions/store";
import {
  applyGrillEvent,
  planNextRound,
  questionToAnswer,
  questionToGrade,
  questionToHint,
  questionToSimplify,
  withChoicesShuffled,
  type RoundPlan,
} from "./rules";

// `language` is read when each busy message is shown.
export function createGrillCommands(
  store: SessionStore,
  tutor: GrillTutor,
  language: () => Language,
): CommandHandler<GrillCommand> {
  const busy = () => stringsFor(language()).server.busy;
  // The records as the learner sees them in the current Language: Claude's prompts are built from these, while every
  // save goes to the originals. Text Claude adds goes on the version in the Language its call was made in (the
  // Tutor's `writtenIn`).
  const shown = (session: Session, grill: GrillProgress) => {
    const shownIn = language();
    return { session: overlaySession(session, shownIn), grill: overlayGrill(grill, shownIn) };
  };

  // Claude writes the planned Round, following up on the earlier ones, and Grill moves on to it.
  async function buildRound(
    sessionId: string,
    session: Session,
    grill: GrillProgress,
    plan: RoundPlan,
    signal: AbortSignal,
  ) {
    const seen = shown(session, grill);
    const built = await tutor.buildRound({
      session: seen.session,
      sessionFolder: store.sessionFolder(sessionId),
      signal,
      ...conversationOf(grill),
      plan,
      earlierRounds: seen.grill.rounds,
    });
    const progress = applyGrillEvent(grill, session.ideas, {
      type: "roundBuilt",
      questions: built.questions,
      writtenIn: built.writtenIn,
    });
    // The new Round is the last; its choice Questions' options are saved shuffled.
    const rounds = progress.rounds.map((round) =>
      round.number === plan.number ? withChoicesShuffled(round, sessionId) : round,
    );
    await store.writeRecords(sessionId, {
      session: { ...session, glossary: glossaryWith(session.glossary, built.newGlossaryTerms) },
      grill: { ...progress, rounds, ...conversationAfter(session, built.sdkSessionId) },
    });
  }

  // Claude writes the Summary of the progress saved now, replacing any older one.
  async function writeSummary(sessionId: string, session: Session, grill: GrillProgress, context: CommandContext) {
    context.setBusy(busy().writingSummary);
    const seen = shown(session, grill);
    const summarized = await tutor.summarize({
      session: seen.session,
      sessionFolder: store.sessionFolder(sessionId),
      signal: context.signal,
      ...conversationOf(grill),
      grill: seen.grill,
    });
    await store.writeGrill(sessionId, {
      ...grill,
      summary: summarized.summary,
      ...conversationAfter(session, summarized.sdkSessionId),
    });
  }

  type Answered = { session: Session; grill: GrillProgress };

  // Claude grades the written Answer to an Open answer Question, and the Verdicts are saved.
  async function gradeAnswer(
    sessionId: string,
    grill: GrillProgress,
    questionId: string,
    written: string,
    context: CommandContext,
  ): Promise<Answered> {
    const question = questionToGrade(grill, questionId);
    const answer = written.trim();
    if (answer === "") throw new GrillRuleError("Write an answer first.");
    const session = await store.read(sessionId);
    context.setBusy(busy().grading);
    const seen = shown(session, grill);
    const graded = await tutor.grade({
      session: seen.session,
      sessionFolder: store.sessionFolder(sessionId),
      signal: context.signal,
      ...conversationOf(grill),
      // As the learner saw it when answering.
      question: questionToAnswer(seen.grill, question.id),
      answer,
    });
    const progress = grillWithAdditionsIn(
      grill,
      applyGrillEvent(grill, session.ideas, {
        type: "answerGraded",
        questionId: question.id,
        answer,
        verdicts: graded.verdicts,
        feedback: graded.feedback,
        ...(graded.quote === undefined ? {} : { quote: graded.quote }),
      }),
      graded.writtenIn,
    );
    const answered = { ...progress, ...conversationAfter(session, graded.sdkSessionId) };
    const saved = await store.writeRecords(sessionId, {
      session: { ...session, glossary: glossaryWith(session.glossary, graded.newGlossaryTerms) },
      grill: answered,
    });
    return { session: saved, grill: answered };
  }

  // The app checks the options picked on a choice Question, with no Claude call, and the Verdicts are saved.
  async function checkPicks(
    sessionId: string,
    grill: GrillProgress,
    questionId: string,
    picked: number[],
  ): Promise<Answered> {
    const session = await store.read(sessionId);
    const answered = withExplanationAsFeedback(
      grill,
      applyGrillEvent(grill, session.ideas, { type: "choicesPicked", questionId, picked }),
      questionId,
    );
    await store.writeGrill(sessionId, answered);
    return { session, grill: answered };
  }

  return async (sessionId, command, context) => {
    switch (command.type) {
      case "start": {
        // Already started (a second tab, or a Retry racing the first start): nothing to do.
        if ((await store.readGrill(sessionId)) !== null) return;
        const session = await store.read(sessionId);
        const atBriefing: GrillProgress = { stage: "briefing", ideaProgress: [], rounds: [], sideQuestions: [] };
        // Learn wrote the Briefing: Grill opens at it with no Claude call, and its first call starts its conversation.
        if (session.briefing !== undefined) {
          await store.writeGrill(sessionId, atBriefing);
          return;
        }
        const briefed = await writeBriefing(store, tutor, sessionId, session, context, language);
        await store.writeRecords(sessionId, {
          session: briefed.session,
          grill: { ...atBriefing, ...conversationAfter(session, briefed.sdkSessionId) },
        });
        return;
      }

      case "acceptBriefing": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("The Briefing isn't written yet.");
        if (grill.stage !== "briefing") throw new GrillRuleError("Grill has already gone past its Briefing.");
        const session = await store.read(sessionId);
        // Planned before any call, so a Round the rules refuse never costs one.
        const plan = planNextRound(grill, session.ideas);
        const looked = await lookUpAddedIdeas(store, tutor, sessionId, session, grill, context, language);
        const progress = { ...grill, ...looked.conversation };
        // Saved before the Round is built, so a Retry never looks the ideas up again.
        if (looked.session !== session) {
          try {
            await store.writeRecords(sessionId, { session: looked.session, grill: progress });
          } catch (error) {
            // Saved but not its files: accepting again goes on to Round 1, writing them too.
            if (error instanceof FilesNotWrittenError && looked.allFound) {
              throw new RetryWithCommandError({ type: "acceptBriefing" }, error);
            }
            throw error;
          }
        }
        // Grill stays at the Briefing so the learner can keep or remove what wasn't found.
        if (!looked.allFound) return;

        context.setBusy(busy().buildingFirstRound);
        await buildRound(sessionId, looked.session, progress, plan, context.signal);
        return;
      }

      case "nextRound": {
        const grill = await store.readGrill(sessionId);
        // The rules plan Round 1 at the Briefing for acceptBriefing; only that command may start it.
        if (grill === null || grill.stage === "briefing") {
          throw new GrillRuleError("Start Grill from the Briefing first.");
        }
        const session = await store.read(sessionId);
        const plan = planNextRound(grill, session.ideas);
        context.setBusy(plan.kind === "final" ? busy().buildingFinalRound : busy().buildingNextRound);
        await buildRound(sessionId, session, grill, plan, context.signal);
        return;
      }

      case "writeSummary": {
        const grill = await store.readGrill(sessionId);
        if (grill === null || grill.stage === "briefing") {
          throw new GrillRuleError("Start Grill from the Briefing first.");
        }
        await writeSummary(sessionId, await store.read(sessionId), grill, context);
        return;
      }

      case "answer": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        // A written Answer goes to Claude, picks to the app's check: the rules refuse either on a Question of the
        // other format, or one already closed.
        let answered: Answered;
        try {
          answered =
            command.answer === undefined
              ? await checkPicks(sessionId, grill, command.questionId, command.picked ?? [])
              : await gradeAnswer(sessionId, grill, command.questionId, command.answer, context);
        } catch (error) {
          // The Verdicts are saved but not their files: an Answer that finished Grill goes on to the Summary, which
          // writes them too.
          if (error instanceof FilesNotWrittenError && (await store.readGrill(sessionId))?.stage === "finished") {
            throw new RetryWithCommandError({ type: "writeSummary" }, error);
          }
          throw error;
        }
        // The Verdicts are saved first, so a Summary that fails never loses them, and Retry writes only the Summary.
        if (answered.grill.stage === "finished") {
          try {
            await writeSummary(sessionId, answered.session, answered.grill, context);
          } catch (error) {
            // A Summary saved but not its files: Retry only writes them.
            if (error instanceof FilesNotWrittenError) throw error;
            throw new RetryWithCommandError({ type: "writeSummary" }, error);
          }
        }
        return;
      }

      case "hint": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const question = questionToHint(grill, command.questionId);
        const session = await store.read(sessionId);
        context.setBusy(busy().thinkingOfHint);
        const seen = shown(session, grill);
        const hinted = await tutor.hint({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(grill),
          question: questionToHint(seen.grill, question.id),
        });
        const progress = grillWithAdditionsIn(
          grill,
          applyGrillEvent(grill, session.ideas, { type: "hintGiven", questionId: question.id, hint: hinted.hint }),
          hinted.writtenIn,
        );
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, hinted.newGlossaryTerms) },
          grill: { ...progress, ...conversationAfter(session, hinted.sdkSessionId) },
        });
        return;
      }

      case "giveUp": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const question = questionToAnswer(grill, command.questionId);
        const session = await store.read(sessionId);
        // A choice Question was written with its explanation and quote: no Claude call.
        if (isChoiceQuestion(question)) {
          const gaveUp = applyGrillEvent(grill, session.ideas, {
            type: "gaveUp",
            questionId: question.id,
            explanation: question.explanation,
            quote: question.quote,
          });
          await store.writeGrill(sessionId, withExplanationAsFeedback(grill, gaveUp, question.id));
          return;
        }
        context.setBusy(busy().explaining);
        const seen = shown(session, grill);
        const explained = await tutor.explain({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(grill),
          question: questionToAnswer(seen.grill, question.id),
        });
        const progress = grillWithAdditionsIn(
          grill,
          applyGrillEvent(grill, session.ideas, {
            type: "gaveUp",
            questionId: question.id,
            explanation: explained.explanation,
            quote: explained.quote,
          }),
          explained.writtenIn,
        );
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, explained.newGlossaryTerms) },
          grill: { ...progress, ...conversationAfter(session, explained.sdkSessionId) },
        });
        return;
      }

      // Answered beside the Rounds: no Status, Level or Question changes.
      case "sideQuestion": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const question = command.question.trim();
        if (question === "") throw new GrillRuleError("Write a question first.");
        const session = await store.read(sessionId);
        context.setBusy(busy().askingClaude);
        const seen = shown(session, grill);
        const answered = await tutor.answerSideQuestion({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(grill),
          question,
          openQuestions: seen.grill.rounds
            .flatMap((round) => round.questions)
            .filter((open) => !isQuestionClosed(open)),
        });
        await store.writeRecords(sessionId, {
          session: { ...session, glossary: glossaryWith(session.glossary, answered.newGlossaryTerms) },
          grill: {
            ...grill,
            sideQuestions: [...grill.sideQuestions, { question, ...answered.sideAnswer }],
            ...conversationAfter(session, answered.sdkSessionId),
          },
        });
        return;
      }

      // "Say that again, simpler": the simpler version is kept on the text it restates.
      case "simplify": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const session = await store.read(sessionId);
        const { target } = command;
        // The text as the learner sees it is what is said again.
        const seen = shown(session, grill);
        const text = textToSimplify(seen.session, seen.grill, target);
        context.setBusy(busy().simplifying);
        const simplified = await tutor.simplify({
          session: seen.session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          ...conversationOf(grill),
          text,
        });
        let progress: GrillProgress = { ...grill, ...conversationAfter(session, simplified.sdkSessionId) };
        let simplerSession: Session | undefined;
        switch (target.kind) {
          case "briefing":
            simplerSession = {
              ...session,
              briefing: withSimplerSummary(session, simplified.simpler, simplified.writtenIn),
            };
            break;
          case "feedback":
            progress = applyGrillEvent(progress, session.ideas, {
              type: "feedbackSimplified",
              questionId: target.questionId,
              simpler: simplified.simpler,
            });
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
        const simpler = grillWithAdditionsIn(grill, progress, simplified.writtenIn);
        await store.writeRecords(
          sessionId,
          simplerSession === undefined ? { grill: simpler } : { session: simplerSession, grill: simpler },
        );
        return;
      }

      // Back to the saved Briefing with no Claude call: the service has cancelled Grill's other commands already.
      case "startOver": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const session = await store.read(sessionId);
        // Deleted first, so a Start over that fails is retried whole and never leaves a transcript behind.
        if (grill.sdkSessionId !== undefined) await store.deleteTranscript(sessionId, grill.sdkSessionId);
        await store.writeGrill(sessionId, applyGrillEvent(grill, session.ideas, { type: "startedOver" }));
        return;
      }

      case "compact": {
        const grill = await store.readGrill(sessionId);
        if (grill?.sdkSessionId === undefined) {
          throw new GrillRuleError("Grill has no Claude conversation to compact yet.");
        }
        const session = await store.read(sessionId);
        context.setBusy(busy().compactingGrill);
        const compacted = await tutor.compact({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: grill.sdkSessionId,
        });
        await store.writeGrill(sessionId, { ...grill, sdkSessionId: compacted.sdkSessionId });
        return;
      }

      // Only the panel empties: Claude's conversation still holds the answers until a Compact. The simpler versions
      // go with their answers, and a simplify sent from a page that still shows them names an answer no longer there.
      case "clearSideQuestions": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        await store.writeGrill(sessionId, { ...grill, sideQuestions: [] });
        return;
      }
    }
  };
}

// The text "Say that again, simpler" restates, or a rule error before any Claude call.
function textToSimplify(session: Session, grill: GrillProgress, target: SimplifyTarget): string {
  switch (target.kind) {
    case "briefing":
      if (session.briefing === undefined) throw new GrillRuleError("The Briefing isn't written yet.");
      return session.briefing.summary;
    case "feedback":
      return questionToSimplify(grill, target.questionId).feedback;
    case "sideAnswer": {
      const asked = grill.sideQuestions[target.sideQuestionIndex];
      if (asked === undefined) throw new GrillRuleError("There is no such Side question.");
      return asked.answer;
    }
  }
}
