import type { ReactElement } from "react";
import type { SessionView } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";

// The last failed command's message, with Retry re-sending that command.
export function ErrorBanner({ view, send }: { view: SessionView; send: LiveSession["send"] }): ReactElement | null {
  if (view.error === null) return null;
  const { command, message } = view.error;
  return (
    <div className="error-banner" role="alert">
      <span>{message}</span>
      <button type="button" disabled={view.busy !== null} onClick={() => send(command)}>
        Retry
      </button>
    </div>
  );
}
