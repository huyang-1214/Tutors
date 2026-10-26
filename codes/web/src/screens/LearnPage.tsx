import { useEffect, useRef, type ReactElement } from "react";
import { isOwnErrorOf } from "../components/ErrorBanner";
import { TranslationVisit } from "../components/TranslationBanner";
import { useSession } from "../useSession";
import { BriefingScreen } from "./BriefingScreen";
import { LearnScreen } from "./LearnScreen";
import { StartingState } from "./SessionPage";

// The Learn Session page: starts Learn once if it hasn't started (at the Briefing Grill wrote, with no Claude call),
// waits for the Briefing, then shows it until Learn moves past it, and the Lessons after. `ideaId` (`?idea=`) is the
// Key idea to learn first.
export function LearnPage({ sessionId, ideaId }: { sessionId: string; ideaId?: string }): ReactElement {
  const { view, loadError, send } = useSession(sessionId, "learn");

  // Creating a Session in Learn already starts it; this covers a start lost to a restart of the app, and a Session
  // begun in Grill.
  const startSent = useRef(false);
  useEffect(() => {
    if (view === null || view.learn !== null || view.busy !== null || isOwnErrorOf("learn", view.error)) return;
    if (startSent.current) return;
    startSent.current = true;
    void send({ type: "learnStart" });
  }, [view, send]);

  if (view === null || view.learn === null) {
    return <StartingState mode="learn" view={view} loadError={loadError} send={send} />;
  }

  return (
    <TranslationVisit>
      {loadError !== null && <p className="problem page-problem">{loadError}</p>}
      {view.learn.stage === "briefing" ? (
        <BriefingScreen mode="learn" view={view} send={send} firstIdeaId={ideaId} />
      ) : (
        <LearnScreen view={view} learn={view.learn} send={send} ideaId={ideaId} />
      )}
    </TranslationVisit>
  );
}
