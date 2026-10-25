import { useEffect, useRef, useState, type ReactElement } from "react";
import { ideaStandingOf, isQuestionClosed } from "../../../shared/grillLimits";
import { ideaLessonOf, isLessonDone } from "../../../shared/lessonProgress";
import { statusIcons } from "../../../shared/levels";
import { locationLabel } from "../../../shared/locations";
import type { GrillProgress, KeyIdea, LearnProgress, SessionView } from "../../../shared/schemas";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlossaryList } from "../components/GlossaryList";
import { LevelBar } from "../components/levels";
import { MathText } from "../components/MathText";
import { QuestionCard } from "../components/QuestionCard";
import { SessionTopBar } from "../components/SessionTopBar";
import { SideQuestions } from "../components/SideQuestions";
import { StartOverButton } from "../components/StartOverDialog";
import type { LiveSession } from "../useSession";

// The latest Round's Questions in the centre; every Key idea's Status and Level on the right, which can be hidden.
export function RoundScreen({
  view,
  grill,
  send,
  onSummary,
}: {
  view: SessionView;
  grill: GrillProgress;
  send: LiveSession["send"];
  // "📝 Summary so far": shows the Summary screen while Claude writes it.
  onSummary: () => void;
}): ReactElement {
  const { session } = view;
  const [panelShown, setPanelShown] = useState(true);
  const round = grill.rounds.at(-1);
  // A new Round opens at its first Question, not where the last one was scrolled to.
  const centre = useRef<HTMLElement>(null);
  useEffect(() => {
    centre.current?.scrollTo({ top: 0 });
  }, [round?.number]);
  const understood = grill.ideaProgress.filter(({ status }) => status === "understood").length;
  const understoodOfAll = `${understood}/${session.ideas.length}`;
  // With every idea understood, the next Round is a Final round.
  const finalNext = understood === session.ideas.length;
  return (
    <>
      <SessionTopBar
        mode="grill"
        session={session}
        busy={view.busy}
        subtitle={round === undefined ? "Grill" : `Round ${round.number}`}
        send={send}
        startOver={<StartOverButton view={view} send={send} />}
      >
        <button type="button" className="link-button" onClick={() => setPanelShown(!panelShown)}>
          💡 Key ideas {understoodOfAll} {panelShown ? "▾" : "▸"}
        </button>
        <button
          type="button"
          className="link-button"
          disabled={view.busy !== null}
          title="Claude writes where you stand now; Grill carries on when you come back"
          onClick={onSummary}
        >
          📝 Summary so far
        </button>
      </SessionTopBar>
      <div className={panelShown ? "round-screen" : "round-screen panel-hidden"}>
        <section ref={centre} className="round-centre">
          <ErrorBanner mode="grill" view={view} send={send} />
          {round !== undefined && (
            <>
              <h2>
                Round {round.number} {round.kind === "final" && <span className="tag">Final round</span>}
              </h2>
              {round.kind === "final" && (
                <p className="muted">
                  Every question connects several key ideas at Grill level. Pass by getting every one right, unhinted.
                </p>
              )}
              {round.questions.map((question, index) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  number={index + 1}
                  session={session}
                  busy={view.busy}
                  send={send}
                />
              ))}
              {round.questions.every(isQuestionClosed) && (
                <div className="round-actions">
                  {view.busy?.command.type === "nextRound" && <span className="muted">⏳ {view.busy.message}</span>}
                  <button
                    type="button"
                    className="primary-button"
                    disabled={view.busy !== null}
                    onClick={() => send({ type: "nextRound" })}
                  >
                    {finalNext ? "Start the Final round →" : "Next round →"}
                  </button>
                </div>
              )}
            </>
          )}
          <hr />
          <SideQuestions
            mode="grill"
            view={view}
            sideQuestions={grill.sideQuestions}
            sdkSessionId={grill.sdkSessionId}
            send={send}
          />
        </section>
        {panelShown && (
          <aside className="round-side">
            <h3>Key ideas {understoodOfAll} understood</h3>
            <div className="progress-bar">
              <div style={{ width: `${(100 * understood) / Math.max(1, session.ideas.length)}%` }} />
            </div>
            <ul className="idea-progress">
              {session.ideas.map((idea) => {
                const { status, level } = ideaStandingOf(grill, idea.id);
                return (
                  <li key={idea.id} title={ideaTooltip(idea)}>
                    <span aria-label={status}>{statusIcons[status]}</span>
                    <MathText text={idea.title} glossary={session.glossary} />
                    {lessonDone(view.learn, idea.id) && <span className="lesson-done-tag">📘 lesson done</span>}
                    <LevelBar level={level} />
                  </li>
                );
              })}
            </ul>
            <h3>Glossary</h3>
            <GlossaryList glossary={session.glossary} editable={{ busy: view.busy !== null, send }} />
          </aside>
        )}
      </div>
    </>
  );
}

// Whether Learn's Lesson on the idea is done.
function lessonDone(learn: LearnProgress | null, ideaId: string): boolean {
  const lesson = learn === null ? undefined : ideaLessonOf(learn, ideaId);
  return lesson !== undefined && isLessonDone(lesson);
}

function ideaTooltip({ description, sources }: KeyIdea): string {
  if (sources.length === 0) return description;
  return `${description}\n📄 ${sources.map(locationLabel).join(" · ")}`;
}
