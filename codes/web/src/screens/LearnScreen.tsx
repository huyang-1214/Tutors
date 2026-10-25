import type { ReactElement } from "react";
import type { SessionView } from "../../../shared/schemas";
import { ErrorBanner } from "../components/ErrorBanner";
import { MathText } from "../components/MathText";
import { SessionTopBar } from "../components/SessionTopBar";
import type { LiveSession } from "../useSession";

// Learn past its Briefing: the Key ideas to learn. Lessons are written here from ticket 03 of the Learn spec on.
export function LearnScreen({ view, send }: { view: SessionView; send: LiveSession["send"] }): ReactElement {
  const { session } = view;
  return (
    <>
      <SessionTopBar mode="learn" session={session} busy={view.busy} subtitle="Learn" send={send} />
      <div className="briefing">
        <ErrorBanner mode="learn" view={view} send={send} />
        <h2>Key ideas</h2>
        <ol>
          {session.ideas.map((idea) => (
            <li key={idea.id}>
              <MathText text={idea.title} glossary={session.glossary} />
            </li>
          ))}
        </ol>
        <p className="muted">Lessons arrive in a coming build of Learn.</p>
      </div>
    </>
  );
}
