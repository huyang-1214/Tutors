// Grill's command handlers. Each reads the records, dry-runs the Grill rules, says what Claude is doing, calls the
// Tutor, applies the event and saves the result.
import { isQuestionClosed } from "../../shared/grillLimits";
import type { GrillCommand, GrillProgress, Session, SimplifyTarget } from "../../shared/schemas";
import type { GrillTutor } from "../claude/tutor";
import { GrillRuleError, RetryWithCommandError } from "../errors";
import type { CommandContext, CommandHandler } from "../sessions/service";
import type { SessionStore } from "../sessions/store";
import {
  applyGrillEvent,
  planNextRound,
  questionToAnswer,
  questionToHint,
  questionToSimplify,
  type RoundPlan,
} from "./rules";

export function createGrillCommands(store: SessionStore, tutor: GrillTutor): CommandHandler<GrillCommand> {
  // Claude writes the planned Round, following up on the earlier ones, and Grill moves on to it.
  async function buildRound(
    sessionId: string,
    session: Session,
    grill: GrillProgress,
    plan: RoundPlan,
    signal: AbortSignal,
  ) {
    const built = await tutor.buildRound({
      session,
      sessionFolder: store.sessionFolder(sessionId),
      signal,
      sdkSessionId: grill.sdkSessionId,
      plan,
      earlierRounds: grill.rounds,
    });
    const progress = applyGrillEvent(grill, session.ideas, { type: "roundBuilt", questions: built.questions });
    await store.write({ ...session, glossary: built.glossary });
    await store.writeGrill(sessionId, { ...progress, sdkSessionId: built.sdkSessionId });
  }

  // Claude writes the Summary of the progress saved now, replacing any older one.
  async function writeSummary(sessionId: string, session: Session, grill: GrillProgress, context: CommandContext) {
    context.setBusy("Writing your summary…");
    const summarized = await tutor.summarize({
      session,
      sessionFolder: store.sessionFolder(sessionId),
      signal: context.signal,
      sdkSessionId: grill.sdkSessionId,
      grill,
    });
    await store.writeGrill(sessionId, { ...grill, summary: summarized.summary, sdkSessionId: summarized.sdkSessionId });
  }

  return async (sessionId, command, context) => {
    switch (command.type) {
      case "start": {
        // Already started (a second tab, or a Retry racing the first start): nothing to do.
        if ((await store.readGrill(sessionId)) !== null) return;
        const session = await store.read(sessionId);
        context.setBusy("Reading documents…");
        const briefed = await tutor.brief({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
        });
        await store.write({
          ...session,
          briefing: { summary: briefed.summary },
          ideas: briefed.ideas,
          glossary: briefed.glossary,
        });
        await store.writeGrill(sessionId, {
          stage: "briefing",
          sdkSessionId: briefed.sdkSessionId,
          ideaProgress: [],
          rounds: [],
          sideQuestions: [],
        });
        return;
      }

      case "acceptBriefing": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("The Briefing isn't written yet.");
        if (grill.stage !== "briefing") throw new GrillRuleError("Grill has already gone past its Briefing.");
        let session = await store.read(sessionId);
        let sdkSessionId = grill.sdkSessionId;
        const sessionFolder = store.sessionFolder(sessionId);
        // Planned before any call, so a Round the rules refuse never costs one.
        const plan = planNextRound(grill, session.ideas);

        // An added idea is looked up once; one the Documents don't cover stays flagged, and Start again keeps it.
        const added = session.ideas.filter(
          (idea) => idea.addedByYou && idea.sources.length === 0 && !idea.notInDocuments,
        );
        if (added.length > 0) {
          context.setBusy("Looking for your ideas in the documents…");
          const found = await tutor.findSources({
            session,
            sessionFolder,
            sdkSessionId,
            ideas: added,
            signal: context.signal,
          });
          sdkSessionId = found.sdkSessionId;
          const sourcesOf = new Map(found.sources.map(({ ideaId, sources }) => [ideaId, sources]));
          session = await store.write({
            ...session,
            ideas: session.ideas.map((idea) => {
              const sources = sourcesOf.get(idea.id);
              if (sources === undefined) return idea;
              return sources.length > 0 ? { ...idea, sources } : { ...idea, notInDocuments: true };
            }),
          });
          await store.writeGrill(sessionId, { ...grill, sdkSessionId });
          // Grill stays at the Briefing so the learner can keep or remove what wasn't found.
          if (found.sources.some(({ sources }) => sources.length === 0)) return;
        }

        context.setBusy("Building Round 1…");
        await buildRound(sessionId, session, { ...grill, sdkSessionId }, plan, context.signal);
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
        context.setBusy(plan.kind === "final" ? "Building the Final round…" : "Building the next round…");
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
        const question = questionToAnswer(grill, command.questionId);
        const answer = command.answer.trim();
        if (answer === "") throw new GrillRuleError("Write an answer first.");
        const session = await store.read(sessionId);
        context.setBusy("Grading…");
        const graded = await tutor.grade({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: grill.sdkSessionId,
          question,
          answer,
        });
        const progress = applyGrillEvent(grill, session.ideas, {
          type: "answerGraded",
          questionId: question.id,
          answer,
          verdicts: graded.verdicts,
          feedback: graded.feedback,
          ...(graded.quote === undefined ? {} : { quote: graded.quote }),
        });
        const saved = await store.write({ ...session, glossary: graded.glossary });
        const answered = { ...progress, sdkSessionId: graded.sdkSessionId };
        await store.writeGrill(sessionId, answered);
        // The Verdicts are saved first, so a Summary that fails never loses them, and Retry writes only the Summary.
        if (answered.stage === "finished") {
          try {
            await writeSummary(sessionId, saved, answered, context);
          } catch (error) {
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
        context.setBusy("Thinking of a hint…");
        const hinted = await tutor.hint({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: grill.sdkSessionId,
          question,
        });
        const progress = applyGrillEvent(grill, session.ideas, {
          type: "hintGiven",
          questionId: question.id,
          hint: hinted.hint,
        });
        await store.write({ ...session, glossary: hinted.glossary });
        await store.writeGrill(sessionId, { ...progress, sdkSessionId: hinted.sdkSessionId });
        return;
      }

      case "giveUp": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const question = questionToAnswer(grill, command.questionId);
        const session = await store.read(sessionId);
        context.setBusy("Explaining…");
        const explained = await tutor.explain({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: grill.sdkSessionId,
          question,
        });
        const progress = applyGrillEvent(grill, session.ideas, {
          type: "gaveUp",
          questionId: question.id,
          explanation: explained.explanation,
          quote: explained.quote,
        });
        await store.write({ ...session, glossary: explained.glossary });
        await store.writeGrill(sessionId, { ...progress, sdkSessionId: explained.sdkSessionId });
        return;
      }

      // Answered beside the Rounds: no Status, Level or Question changes.
      case "sideQuestion": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const question = command.question.trim();
        if (question === "") throw new GrillRuleError("Write a question first.");
        const session = await store.read(sessionId);
        context.setBusy("Asking Claude…");
        const answered = await tutor.answerSideQuestion({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: grill.sdkSessionId,
          question,
          openQuestions: grill.rounds.flatMap((round) => round.questions).filter((open) => !isQuestionClosed(open)),
        });
        await store.write({ ...session, glossary: answered.glossary });
        await store.writeGrill(sessionId, {
          ...grill,
          sideQuestions: [...grill.sideQuestions, { question, ...answered.sideAnswer }],
          sdkSessionId: answered.sdkSessionId,
        });
        return;
      }

      // "Say that again, simpler": the simpler version is kept on the text it restates.
      case "simplify": {
        const grill = await store.readGrill(sessionId);
        if (grill === null) throw new GrillRuleError("Grill hasn't started yet.");
        const session = await store.read(sessionId);
        const { target } = command;
        const text = textToSimplify(session, grill, target);
        context.setBusy("Simplifying…");
        const simplified = await tutor.simplify({
          session,
          sessionFolder: store.sessionFolder(sessionId),
          signal: context.signal,
          sdkSessionId: grill.sdkSessionId,
          text,
        });
        let progress: GrillProgress = { ...grill, sdkSessionId: simplified.sdkSessionId };
        switch (target.kind) {
          // `text` is the Briefing summary.
          case "briefing":
            await store.write({ ...session, briefing: { summary: text, simplerSummary: simplified.simpler } });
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
        await store.writeGrill(sessionId, progress);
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
        context.setBusy("Compacting Claude's memory of this Grill…");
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
