// A Session's view, kept live: loaded once, then replaced by every view on the Session events stream.
import { useCallback, useEffect, useState } from "react";
import { sessionEventSchema, type Mode, type SessionCommand, type SessionView } from "../../shared/schemas";
import { fetchSessionView, problemOf, sendCommand, sessionEventsPath } from "./api";
import { useStrings } from "./language";
import { forgetSession, homePath, navigate, rememberSession } from "./router";

export type LiveSession = {
  view: SessionView | null;
  // A failed load or command; a view already loaded stays on the page.
  loadError: string | null;
  send(command: SessionCommand): Promise<SessionView | null>;
};

// `mode` is the Mode of the page showing the Session, which the left bar's button for that Mode leads back to.
export function useSession(sessionId: string, mode: Mode): LiveSession {
  const unreachable = useStrings().shell.serverNoAnswer;
  const [view, setView] = useState<SessionView | null>(null);
  // Kept as the error, so its message follows the Language.
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);

  useEffect(() => {
    let current = true;
    fetchSessionView(sessionId).then(
      (loaded) => {
        rememberSession(mode, loaded.session.id);
        if (current) setView(loaded);
      },
      (error: unknown) => {
        forgetSession(sessionId);
        if (current) setFailure({ error });
      },
    );
    // EventSource reconnects by itself after a network blip.
    const events = new EventSource(sessionEventsPath(sessionId));
    events.onmessage = (message: MessageEvent<string>) => {
      const event = sessionEventSchema.safeParse(JSON.parse(message.data));
      if (!event.success || !current) return;
      if (event.data.type === "removed") {
        events.close();
        forgetSession(sessionId);
        navigate(homePath(mode));
        return;
      }
      setView(event.data.view);
      setFailure(null);
    };
    return () => {
      current = false;
      events.close();
    };
  }, [sessionId, mode]);

  const send = useCallback(
    async (command: SessionCommand): Promise<SessionView | null> => {
      try {
        const next = await sendCommand(sessionId, command);
        setView(next);
        setFailure(null);
        return next;
      } catch (error) {
        setFailure({ error });
        return null;
      }
    },
    [sessionId],
  );

  const loadError = failure === null ? null : problemOf(failure.error, unreachable);
  return { view, loadError, send };
}
