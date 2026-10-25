import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { navigate } from "../router";
import { useSession } from "../useSession";
import { BriefingScreen } from "./BriefingScreen";
import { RoundScreen } from "./RoundScreen";
import { SummaryScreen } from "./SummaryScreen";

// The Grill Session page: starts Grill once if it hasn't started, waits for the Briefing, then shows the Briefing
// until Grill moves past it, the Round after, and the Summary once Grill has finished.
export function SessionPage({ sessionId }: { sessionId: string }): ReactElement {
  const { view, loadError, send } = useSession(sessionId);
  // "📝 Summary so far" shows the Summary in place of the Round until "← Back to questions".
  const [summaryShown, setSummaryShown] = useState(false);
  // Start over from the Summary so far goes back to the Briefing, and Round 1 must show after it, not the Summary.
  const atBriefing = view?.grill?.stage === "briefing";
  if (atBriefing && summaryShown) setSummaryShown(false);

  // Creating a Session already starts Grill; this covers a start lost to a restart of the app.
  const startSent = useRef(false);
  useEffect(() => {
    if (view === null || view.grill !== null || view.busy !== null || view.error !== null) return;
    if (startSent.current) return;
    startSent.current = true;
    void send({ type: "start" });
  }, [view, send]);

  if (view === null) {
    return (
      <CentredState>
        <p className={loadError === null ? "muted" : "problem"}>{loadError ?? "Loading…"}</p>
      </CentredState>
    );
  }

  if (view.grill === null) {
    const failed = view.error;
    return (
      <CentredState>
        {failed !== null ? (
          <>
            <p className="problem">Claude couldn't read the documents: {failed.message}</p>
            <button
              type="button"
              className="primary-button"
              disabled={view.busy !== null}
              onClick={() => void send(failed.command)}
            >
              Retry
            </button>
          </>
        ) : (
          <p className="muted">⏳ {view.busy?.message ?? "Reading documents…"} (usually 20–30 seconds)</p>
        )}
        {loadError !== null && <p className="problem">{loadError}</p>}
      </CentredState>
    );
  }

  return (
    <>
      {loadError !== null && <p className="problem page-problem">{loadError}</p>}
      {view.grill.stage === "briefing" ? (
        <BriefingScreen view={view} send={send} />
      ) : view.grill.stage === "finished" || summaryShown ? (
        <SummaryScreen view={view} grill={view.grill} send={send} onBack={() => setSummaryShown(false)} />
      ) : (
        <RoundScreen
          view={view}
          grill={view.grill}
          send={send}
          onSummary={() => {
            setSummaryShown(true);
            void send({ type: "writeSummary" });
          }}
        />
      )}
    </>
  );
}

function CentredState({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="centred-state">
      {children}
      <button type="button" className="link-button" onClick={() => navigate("/")}>
        ← Back to Grill home
      </button>
    </div>
  );
}
