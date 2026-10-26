import type { ReactElement } from "react";
import { modeOfCommand } from "../../../shared/modes";
import type { Mode, SessionView } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";

// The last failed command's message, with Retry re-sending that command. A page of `mode` shows only its own Mode's
// failures and the shared commands'; the other Mode's page shows its own.
export function ErrorBanner({
  mode,
  view,
  send,
}: {
  mode: Mode;
  view: SessionView;
  send: LiveSession["send"];
}): ReactElement | null {
  const strings = useStrings().shell;
  if (!isErrorOf(mode, view.error)) return null;
  const { command, message } = view.error;
  return (
    <div className="error-banner" role="alert">
      <span>{message}</span>
      <button type="button" disabled={view.busy !== null} onClick={() => send(command)}>
        {strings.retry}
      </button>
    </div>
  );
}

// Whether a page of `mode` shows the error.
export function isErrorOf(mode: Mode, error: SessionView["error"]): error is NonNullable<SessionView["error"]> {
  if (error === null) return false;
  const owner = modeOfCommand(error.command);
  return owner === mode || owner === "shared";
}

// Whether the error is the Mode's own: before the Mode has started, its start failing. A shared command's failure (a
// translation's) doesn't keep the Mode from starting.
export function isOwnErrorOf(mode: Mode, error: SessionView["error"]): error is NonNullable<SessionView["error"]> {
  return error !== null && modeOfCommand(error.command) === mode;
}
