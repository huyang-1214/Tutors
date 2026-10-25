import { useEffect, useRef, useState, type ReactElement } from "react";
import { isQuestionClosed } from "../../../shared/grillLimits";
import { locationLabel } from "../../../shared/locations";
import type { GrillProgress, KeyIdea, SessionCommand, SessionView } from "../../../shared/schemas";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlossaryList } from "../components/GlossaryList";
import { LevelBar, statusIcons } from "../components/levels";
import { MathText } from "../components/MathText";
import { QuestionCard } from "../components/QuestionCard";
import { SessionTopBar } from "../components/SessionTopBar";

// The latest Round's Questions in the centre; every Key idea's Status and Level on the right, which can be hidden.
export function RoundScreen({
  view,
  grill,
  send,
}: {
  view: SessionView;
  grill: GrillProgress;
  send: (command: SessionCommand) => unknown;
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
  return (
    <>
      <SessionTopBar session={session} subtitle={round === undefined ? "Grill" : `Round ${round.number}`}>
        <button type="button" className="link-button" onClick={() => setPanelShown(!panelShown)}>
          💡 Key ideas {understoodOfAll} {panelShown ? "▾" : "▸"}
        </button>
      </SessionTopBar>
      <div className={panelShown ? "round-screen" : "round-screen panel-hidden"}>
        <section ref={centre} className="round-centre">
          <ErrorBanner view={view} send={send} />
          {round !== undefined && (
            <>
              <h2>Round {round.number}</h2>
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
                    Next round →
                  </button>
                </div>
              )}
            </>
          )}
        </section>
        {panelShown && (
          <aside className="round-side">
            <h3>Key ideas {understoodOfAll} understood</h3>
            <div className="progress-bar">
              <div style={{ width: `${(100 * understood) / Math.max(1, session.ideas.length)}%` }} />
            </div>
            <ul className="idea-progress">
              {session.ideas.map((idea) => {
                const { status, level } = grill.ideaProgress.find(({ ideaId }) => ideaId === idea.id) ?? {
                  status: "unseen",
                  level: 1,
                };
                return (
                  <li key={idea.id} title={ideaTooltip(idea)}>
                    <span aria-label={status}>{statusIcons[status]}</span>
                    <MathText text={idea.title} glossary={session.glossary} />
                    <LevelBar level={level} />
                  </li>
                );
              })}
            </ul>
            <h3>Glossary</h3>
            <GlossaryList glossary={session.glossary} />
          </aside>
        )}
      </div>
    </>
  );
}

function ideaTooltip({ description, sources }: KeyIdea): string {
  if (sources.length === 0) return description;
  return `${description}\n📄 ${sources.map(locationLabel).join(" · ")}`;
}
