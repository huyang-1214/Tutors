import type { ReactElement, ReactNode } from "react";
import type { Session } from "../../../shared/schemas";
import { navigate } from "../router";

// The bar on every Session screen, with the screen's own buttons and ↺ Start over on the right. Rename, Copy and the
// model switch arrive with their tickets.
export function SessionTopBar({
  session,
  subtitle,
  children,
}: {
  session: Session;
  subtitle: string;
  children?: ReactNode;
}): ReactElement {
  const directions = session.directions.trim() === "" ? "(none)" : session.directions;
  return (
    <header className="session-top-bar">
      <button type="button" className="link-button" title="Back to Grill home" onClick={() => navigate("/")}>
        ← Grill
      </button>
      <span className="session-title" title={`🔒 Directions: ${directions}`}>
        {session.title} <span className="muted">· {subtitle}</span>
      </span>
      {children !== undefined && <div className="top-bar-actions">{children}</div>}
    </header>
  );
}
