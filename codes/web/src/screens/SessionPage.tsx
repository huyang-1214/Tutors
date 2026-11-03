import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { Mode, SessionView } from "../../../shared/schemas";
import { isOwnErrorOf } from "../components/ErrorBanner";
import { TranslationVisit } from "../components/TranslationBanner";
import { useStrings } from "../language";
import { modePagePath, navigate } from "../router";
import { useSession, type LiveSession } from "../useSession";
import { BriefingScreen } from "./BriefingScreen";
import { RoundScreen } from "./RoundScreen";
import { SummaryScreen } from "./SummaryScreen";

// The Grill Session page: starts Grill once if it hasn't started, waits for the Briefing, then shows the Briefing
// until Grill moves past it, the Round after, and the Summary once Grill has finished.
export function SessionPage({ sessionId }: { sessionId: string }): ReactElement {
  const { view, loadError, send } = useSession(sessionId, "grill");
  // "📝 Summary so far" shows the Summary in place of the Round until "← Back to questions".
  const [summaryShown, setSummaryShown] = useState(false);
  // Start over from the Summary so far goes back to the Briefing, and Round 1 must show after it, not the Summary.
  const atBriefing = view?.grill?.stage === "briefing";
  if (atBriefing && summaryShown) setSummaryShown(false);

  // Creating a Session in Grill already starts it; this covers a start lost to a restart of the app, and a Session
  // begun in Learn, which Grill opens at the Briefing Learn wrote.
  const startSent = useRef(false);
  useEffect(() => {
    if (view === null || view.grill !== null || view.busy !== null || isOwnErrorOf("grill", view.error)) return;
    if (startSent.current) return;
    startSent.current = true;
    void send({ type: "start" });
  }, [view, send]);

  if (view === null || view.grill === null) {
    return <StartingState mode="grill" view={view} loadError={loadError} send={send} />;
  }

  return (
    <TranslationVisit>
      {loadError !== null && <p className="problem page-problem">{loadError}</p>}
      {view.grill.stage === "briefing" ? (
        <BriefingScreen mode="grill" view={view} send={send} />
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
    </TranslationVisit>
  );
}

// A Session page's state before its Mode's screens: loading, the Briefing being written, or its failure, with Retry.
export function StartingState({
  mode,
  view,
  loadError,
  send,
}: {
  mode: Mode;
  view: SessionView | null;
} & Pick<LiveSession, "loadError" | "send">): ReactElement {
  const strings = useStrings().shell;
  if (view === null) {
    return (
      <CentredState mode={mode}>
        <p className={loadError === null ? "muted" : "problem"}>{loadError ?? strings.loading}</p>
      </CentredState>
    );
  }
  const failed = isOwnErrorOf(mode, view.error) ? view.error : null;
  return (
    <CentredState mode={mode}>
      {failed !== null ? (
        <>
          <p className="problem">{strings.readingFailed(failed.message)}</p>
          <button
            type="button"
            className="primary-button"
            disabled={view.busy !== null}
            onClick={() => void send(failed.command)}
          >
            {strings.retry}
          </button>
        </>
      ) : (
        <p className="muted">
          ⏳ {view.busy?.message ?? strings.readingDocuments}
          {strings.readingTakes}
        </p>
      )}
      {loadError !== null && <p className="problem">{loadError}</p>}
    </CentredState>
  );
}

function CentredState({ mode, children }: { mode: Mode; children: ReactNode }): ReactElement {
  const strings = useStrings().shell;
  return (
    <div className="centred-state">
      {children}
      <button type="button" className="link-button" onClick={() => navigate(modePagePath(mode))}>
        {strings.backToModePage(strings.modeNames[mode])}
      </button>
    </div>
  );
}
