import { useEffect, useState, type ReactElement } from "react";
import type { SessionView } from "../../../shared/schemas";
import { ApiError, fetchSessionView } from "../api";
import { navigate } from "../router";

// The Grill Session page. For now it shows what was created; the Briefing and Rounds arrive with later tickets.
export function SessionPage({ sessionId }: { sessionId: string }): ReactElement {
  const [view, setView] = useState<SessionView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchSessionView(sessionId).then(
      (data) => current && setView(data),
      (error: unknown) =>
        current && setLoadError(error instanceof ApiError ? error.message : "The server didn't respond."),
    );
    return () => {
      current = false;
    };
  }, [sessionId]);

  return (
    <div className="centred-state">
      {view !== null ? (
        <>
          <h1>{view.session.title}</h1>
          <p className="muted">📄 {view.session.files.map((document) => document.name).join(", ")}</p>
        </>
      ) : (
        <p className={loadError === null ? "muted" : "problem"}>{loadError ?? "Loading…"}</p>
      )}
      <button type="button" className="link-button" onClick={() => navigate("/")}>
        ← Back to Grill home
      </button>
    </div>
  );
}
