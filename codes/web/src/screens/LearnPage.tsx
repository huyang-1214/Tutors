import { useEffect, useRef, type ReactElement } from "react";
import { isErrorOf } from "../components/ErrorBanner";
import { useStrings } from "../language";
import { useSession } from "../useSession";
import { BriefingScreen } from "./BriefingScreen";
import { LearnScreen } from "./LearnScreen";
import { CentredState } from "./SessionPage";

// The Learn Session page: starts Learn once if it hasn't started (at the Briefing Grill wrote, with no Claude call),
// waits for the Briefing, then shows it until Learn moves past it, and the Lessons after. `ideaId` (`?idea=`) is the
// Key idea to learn first.
export function LearnPage({ sessionId, ideaId }: { sessionId: string; ideaId?: string }): ReactElement {
  const strings = useStrings().learn;
  const { view, loadError, send } = useSession(sessionId, "learn");

  // Creating a Session in Learn already starts it; this covers a start lost to a restart of the app, and a Session
  // begun in Grill.
  const startSent = useRef(false);
  useEffect(() => {
    if (view === null || view.learn !== null || view.busy !== null || isErrorOf("learn", view.error)) return;
    if (startSent.current) return;
    startSent.current = true;
    void send({ type: "learnStart" });
  }, [view, send]);

  if (view === null) {
    return (
      <CentredState mode="learn">
        <p className={loadError === null ? "muted" : "problem"}>{loadError ?? strings.loading}</p>
      </CentredState>
    );
  }

  if (view.learn === null) {
    const failed = isErrorOf("learn", view.error) ? view.error : null;
    return (
      <CentredState mode="learn">
        {failed !== null ? (
          <>
            <p className="problem">{strings.readFailed(failed.message)}</p>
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
            {strings.readingTime}
          </p>
        )}
        {loadError !== null && <p className="problem">{loadError}</p>}
      </CentredState>
    );
  }

  return (
    <>
      {loadError !== null && <p className="problem page-problem">{loadError}</p>}
      {view.learn.stage === "briefing" ? (
        <BriefingScreen mode="learn" view={view} send={send} firstIdeaId={ideaId} />
      ) : (
        <LearnScreen view={view} learn={view.learn} send={send} ideaId={ideaId} />
      )}
    </>
  );
}
