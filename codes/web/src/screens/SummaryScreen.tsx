import type { ReactElement } from "react";
import { ideaStandingOf, isShownChoiceQuestion, optionsAt, wasQuestionMissed } from "../../../shared/grillLimits";
import { statusIcons } from "../../../shared/levels";
import type {
  GrillProgress,
  GrillSummary,
  Question,
  Session,
  SessionView,
  ShownChoiceQuestion,
} from "../../../shared/schemas";
import type { GrillStrings } from "../../../shared/strings/grill";
import { ErrorBanner } from "../components/ErrorBanner";
import { Feedback } from "../components/Feedback";
import { GlossaryList } from "../components/GlossaryList";
import { LevelTag, VerdictBadge } from "../components/levels";
import { MathText } from "../components/MathText";
import { SessionTopBar } from "../components/SessionTopBar";
import { SourceLink } from "../components/SourceViewer";
import { StartOverButton } from "../components/StartOverDialog";
import { TranslationBanner } from "../components/TranslationBanner";
import { useStrings } from "../language";
import { copyPagePath, homePath, navigate } from "../router";
import type { LiveSession } from "../useSession";

// Grill's Summary: "🎉 Finished" once Grill has finished, else the Summary so far, with a way back to the Questions.
// While Claude writes a new Summary the old one is hidden.
export function SummaryScreen({
  view,
  grill,
  send,
  onBack,
}: {
  view: SessionView;
  grill: GrillProgress;
  send: LiveSession["send"];
  // Only for the Summary so far: back to the Round.
  onBack?: () => void;
}): ReactElement {
  const { grill: grillText, shell } = useStrings();
  const finished = grill.stage === "finished";
  const heading = finished ? grillText.finished : grillText.summarySoFar;
  const writing = view.busy?.command.type === "writeSummary" ? view.busy : null;
  return (
    <>
      <SessionTopBar
        mode="grill"
        session={view.session}
        busy={view.busy}
        subtitle={heading}
        send={send}
        startOver={<StartOverButton view={view} send={send} />}
      />
      <TranslationBanner view={view} send={send} />
      <div className="summary">
        <ErrorBanner mode="grill" view={view} send={send} />
        <h2>{heading}</h2>
        <div className="summary-actions">
          {finished ? (
            <>
              <button type="button" className="primary-button" onClick={() => navigate(homePath("grill"))}>
                {grillText.newSession}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => navigate(copyPagePath(view.session.id, "grill"))}
              >
                {shell.copyAsNewSession}
              </button>
              <button type="button" className="link-button" onClick={() => navigate(homePath("grill"))}>
                {grillText.backToGrillHome}
              </button>
            </>
          ) : (
            <button type="button" className="link-button" onClick={onBack}>
              {grillText.backToQuestions}
            </button>
          )}
        </div>
        {writing !== null || (grill.summary === undefined && view.busy !== null) ? (
          <p className="muted">⏳ {(writing ?? view.busy)?.message}</p>
        ) : grill.summary === undefined ? (
          <div className="summary-missing">
            <p className="muted">{grillText.summaryMissing}</p>
            <button type="button" className="primary-button" onClick={() => send({ type: "writeSummary" })}>
              {grillText.writeSummaryNow}
            </button>
          </div>
        ) : (
          <SummarySections view={view} grill={grill} summary={grill.summary} send={send} />
        )}
      </div>
    </>
  );
}

function SummarySections({
  view,
  grill,
  summary,
  send,
}: {
  view: SessionView;
  grill: GrillProgress;
  summary: GrillSummary;
  send: LiveSession["send"];
}): ReactElement {
  const { grill: grillText, labels, shell } = useStrings();
  const { session } = view;
  const glossary = session.glossary;
  const questions = grill.rounds.flatMap((round) =>
    round.questions.map((question, index) => ({ round, question, number: index + 1 })),
  );
  const mistakes = questions.filter(({ question }) => wasQuestionMissed(question));
  return (
    <>
      <h3>{grillText.directionsHeading}</h3>
      <p>{session.directions.trim() === "" ? shell.noDirections : session.directions}</p>

      <h3>{grillText.overviewHeading}</h3>
      <p>
        <MathText text={summary.overview} glossary={glossary} />
      </p>

      <h3>{grillText.keyIdeasHeading}</h3>
      <ul className="summary-ideas">
        {session.ideas.map((idea) => {
          const { status, level } = ideaStandingOf(grill, idea.id);
          const takeaway = summary.takeaways.find(({ ideaId }) => ideaId === idea.id)?.takeaway;
          return (
            <li key={idea.id}>
              <span aria-label={labels.statusNames[status]}>{statusIcons[status]}</span>{" "}
              <strong>
                <MathText text={idea.title} glossary={glossary} />
              </strong>{" "}
              <span className="muted">
                {labels.statusNames[status]} · {labels.levelNames[level]}
              </span>
              {takeaway !== undefined && (
                <div>
                  <MathText text={takeaway} glossary={glossary} />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <h3>{grillText.mistakesHeading}</h3>
      {mistakes.length === 0 ? (
        <p className="muted">{grillText.none}</p>
      ) : (
        mistakes.map(({ round, question, number }) => (
          <article key={question.id} className="question-card">
            <p className="question-text">
              <strong>{grillText.roundAndQuestion(round.number, number)}</strong>{" "}
              <MathText text={question.text} glossary={glossary} />
            </p>
            <p className="question-answer">{answerText(question, session, grillText)}</p>
            {isShownChoiceQuestion(question) && question.correctIndexes !== undefined && (
              <p>
                <span className="tag">{grillText.rightAnswer}</span>{" "}
                <OptionsText question={question} indexes={question.correctIndexes} session={session} />
              </p>
            )}
            <Feedback question={question} session={session} busy={view.busy} send={send} />
          </article>
        ))
      )}

      <h3>{shell.glossary.heading}</h3>
      <GlossaryList glossary={glossary} />

      <h3>{grillText.historyHeading}</h3>
      {grill.rounds.map((round) => (
        <details key={round.number} className="summary-round">
          <summary>{grillText.roundLine(round.number, round.kind === "final", round.questions.length)}</summary>
          {round.questions.map((question, index) => (
            <div key={question.id} className="summary-question">
              <p>
                <strong>{grillText.questionNumber(index + 1)}</strong> <LevelTag level={question.level} />{" "}
                <MathText text={question.text} glossary={glossary} />
              </p>
              <p className="question-answer">{answerText(question, session, grillText)}</p>
              <p>
                {(question.verdicts ?? []).map(({ ideaId, verdict }) => (
                  <span key={ideaId} className="feedback-verdict">
                    <VerdictBadge verdict={verdict} />
                    {question.ideaIds.length > 1 && (
                      <>
                        {" "}
                        <MathText text={titleOf(session, ideaId)} glossary={glossary} />
                      </>
                    )}
                  </span>
                ))}
                {question.hints.length > 0 && grillText.hintsUsed(question.hints.length)}
              </p>
            </div>
          ))}
        </details>
      ))}

      <h3>{grillText.sideQuestionsHeading}</h3>
      {grill.sideQuestions.length === 0 ? (
        <p className="muted">{grillText.none}</p>
      ) : (
        grill.sideQuestions.map(({ question, answer, location, isHint }, index) => (
          <div key={index} className="summary-question">
            <p>
              🙋 <MathText text={question} glossary={glossary} />
            </p>
            <p>
              {isHint === true && shell.sideQuestions.hint}
              <MathText text={answer} glossary={glossary} />
            </p>
            {location !== undefined && <SourceLink session={session} location={location} />}
          </div>
        ))
      )}
    </>
  );
}

function titleOf(session: Session, ideaId: string): string {
  return session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
}

// A choice Answer shows the options picked. A Give up shows as "— I don't know —", an open Question as "— not answered
// yet —".
function answerText(question: Question, session: Session, grillText: GrillStrings): ReactElement | string {
  if (question.answer !== undefined) return <MathText text={question.answer} glossary={session.glossary} />;
  if (isShownChoiceQuestion(question) && question.picked !== undefined) {
    return <OptionsText question={question} indexes={question.picked} session={session} />;
  }
  return question.gaveUp ? grillText.gaveUpAnswer : grillText.notAnsweredYet;
}

// A choice Question's options at the indexes, in one line.
function OptionsText({
  question,
  indexes,
  session,
}: {
  question: ShownChoiceQuestion;
  indexes: readonly number[];
  session: Session;
}): ReactElement {
  const { grill: grillText } = useStrings();
  return <MathText text={optionsAt(question, indexes).join(grillText.optionSeparator)} glossary={session.glossary} />;
}
