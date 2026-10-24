import type { ReactElement } from "react";
import type { SessionCommand, SessionView } from "../../../shared/schemas";

// The last failed command's message, with Retry re-sending that command.
export function ErrorBanner({
  view,
  send,
}: {
  view: SessionView;
  send: (command: SessionCommand) => unknown;
}): ReactElement | null {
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
