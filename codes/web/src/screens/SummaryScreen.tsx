import type { ReactElement } from "react";
import { ideaStandingOf, wasQuestionMissed } from "../../../shared/grillLimits";
import { levelNames, statusIcons } from "../../../shared/levels";
import type { GrillProgress, GrillSummary, Question, Session, SessionView } from "../../../shared/schemas";
import { ErrorBanner } from "../components/ErrorBanner";
import { Feedback } from "../components/Feedback";
import { GlossaryList } from "../components/GlossaryList";
import { LevelTag, VerdictBadge } from "../components/levels";
import { MathText } from "../components/MathText";
import { SessionTopBar } from "../components/SessionTopBar";
import { SourceLink } from "../components/SourceViewer";
import { StartOverButton } from "../components/StartOverDialog";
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
  const finished = grill.stage === "finished";
  const heading = finished ? "🎉 Finished" : "📝 Summary so far";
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
      <div className="summary">
        <ErrorBanner mode="grill" view={view} send={send} />
        <h2>{heading}</h2>
        <div className="summary-actions">
          {finished ? (
            <>
              <button type="button" className="primary-button" onClick={() => navigate(homePath("grill"))}>
                ＋ New session
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => navigate(copyPagePath(view.session.id, "grill"))}
              >
                ⧉ Copy as new session
              </button>
              <button type="button" className="link-button" onClick={() => navigate(homePath("grill"))}>
                ← Back to Grill home
              </button>
            </>
          ) : (
            <button type="button" className="link-button" onClick={onBack}>
              ← Back to questions
            </button>
          )}
        </div>
        {writing !== null || (grill.summary === undefined && view.busy !== null) ? (
          <p className="muted">⏳ {(writing ?? view.busy)?.message}</p>
        ) : grill.summary === undefined ? (
          <div className="summary-missing">
            <p className="muted">The summary isn't written yet.</p>
            <button type="button" className="primary-button" onClick={() => send({ type: "writeSummary" })}>
              Write it now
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
  const { session } = view;
  const glossary = session.glossary;
  const questions = grill.rounds.flatMap((round) =>
    round.questions.map((question, index) => ({ round, question, number: index + 1 })),
  );
  const mistakes = questions.filter(({ question }) => wasQuestionMissed(question));
  return (
    <>
      <h3>Directions</h3>
      <p>{session.directions.trim() === "" ? "(none)" : session.directions}</p>

      <h3>Overview</h3>
      <p>
        <MathText text={summary.overview} glossary={glossary} />
      </p>

      <h3>Key ideas</h3>
      <ul className="summary-ideas">
        {session.ideas.map((idea) => {
          const { status, level } = ideaStandingOf(grill, idea.id);
          const takeaway = summary.takeaways.find(({ ideaId }) => ideaId === idea.id)?.takeaway;
          return (
            <li key={idea.id}>
              <span aria-label={status}>{statusIcons[status]}</span>{" "}
              <strong>
                <MathText text={idea.title} glossary={glossary} />
              </strong>{" "}
              <span className="muted">
                {status} · {levelNames[level]}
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

      <h3>Mistakes and corrections</h3>
      {mistakes.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        mistakes.map(({ round, question, number }) => (
          <article key={question.id} className="question-card">
            <p className="question-text">
              <strong>
                Round {round.number}, Q{number}
              </strong>{" "}
              <MathText text={question.text} glossary={glossary} />
            </p>
            <p className="question-answer">{answerText(question, session)}</p>
            <Feedback question={question} session={session} busy={view.busy} send={send} />
          </article>
        ))
      )}

      <h3>Glossary</h3>
      <GlossaryList glossary={glossary} />

      <h3>Question and answer history</h3>
      {grill.rounds.map((round) => (
        <details key={round.number} className="summary-round">
          <summary>
            Round {round.number}
            {round.kind === "final" && " · Final round"} · {round.questions.length} question
            {round.questions.length === 1 ? "" : "s"}
          </summary>
          {round.questions.map((question, index) => (
            <div key={question.id} className="summary-question">
              <p>
                <strong>Q{index + 1}</strong> <LevelTag level={question.level} />{" "}
                <MathText text={question.text} glossary={glossary} />
              </p>
              <p className="question-answer">{answerText(question, session)}</p>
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
                {question.hints.length > 0 &&
                  ` · ${question.hints.length} hint${question.hints.length === 1 ? "" : "s"}`}
              </p>
            </div>
          ))}
        </details>
      ))}

      <h3>Side questions</h3>
      {grill.sideQuestions.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        grill.sideQuestions.map(({ question, answer, location, isHint }, index) => (
          <div key={index} className="summary-question">
            <p>
              🙋 <MathText text={question} glossary={glossary} />
            </p>
            <p>
              {isHint === true && "(A hint, since it's about an open question) "}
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

// A Give up shows as "— I don't know —", an open Question as "— not answered yet —".
function answerText(question: Question, session: Session): ReactElement | string {
  if (question.answer !== undefined) return <MathText text={question.answer} glossary={session.glossary} />;
  return question.gaveUp ? "— I don't know —" : "— not answered yet —";
}
