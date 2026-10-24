import type { ReactElement } from "react";
import { locationLabel } from "../../../shared/locations";
import type { SessionCommand, SessionView } from "../../../shared/schemas";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlossaryList } from "../components/GlossaryList";
import { MathText } from "../components/MathText";
import { SessionTopBar } from "../components/SessionTopBar";

// The Briefing Claude wrote, read-only: editing the Key ideas and starting Round 1 arrive with ticket 05.
export function BriefingScreen({
  view,
  send,
}: {
  view: SessionView;
  send: (command: SessionCommand) => unknown;
}): ReactElement {
  const { session } = view;
  return (
    <>
      <SessionTopBar session={session} subtitle="Briefing" />
      <div className="briefing">
        <ErrorBanner view={view} send={send} />
        <h2>Briefing</h2>
        {session.briefing !== undefined && (
          <p>
            <MathText text={session.briefing.summary} glossary={session.glossary} />
          </p>
        )}
        <p className="muted">📄 {session.files.map((document) => document.name).join(", ")}</p>

        <h3>Key ideas ({session.ideas.length})</h3>
        <ol className="idea-cards">
          {session.ideas.map((idea, index) => (
            <li key={idea.id} className="idea-card">
              <div className="idea-title">
                <span className="idea-number">{index + 1}</span>
                <MathText text={idea.title} glossary={session.glossary} />
              </div>
              <p>
                <MathText text={idea.description} glossary={session.glossary} />
              </p>
              <p className="idea-sources muted">
                {idea.sources.map((source) => `📄 ${locationLabel(source)}`).join(" · ")}
              </p>
            </li>
          ))}
        </ol>

        <h3>Glossary</h3>
        <GlossaryList glossary={session.glossary} />
      </div>
    </>
  );
}
