import type { ReactElement } from "react";
import type { Session } from "../../../shared/schemas";
import { navigate } from "../router";

// The bar on every Session screen. Rename, Start over, Copy and the model switch arrive with their tickets.
export function SessionTopBar({ session, subtitle }: { session: Session; subtitle: string }): ReactElement {
  const directions = session.directions.trim() === "" ? "(none)" : session.directions;
  return (
    <header className="session-top-bar">
      <button type="button" className="link-button" title="Back to Grill home" onClick={() => navigate("/")}>
        ← Grill
      </button>
      <span className="session-title" title={`🔒 Directions: ${directions}`}>
        {session.title} <span className="muted">· {subtitle}</span>
      </span>
    </header>
  );
}
