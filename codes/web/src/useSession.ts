// A Session's view, kept live: loaded once, then replaced by every view on the Session events stream.
import { useCallback, useEffect, useRef, useState } from "react";
import { sessionEventSchema, type Mode, type SessionCommand, type SessionView } from "../../shared/schemas";
import { fetchSessionView, sendCommand, sessionEventsPath } from "./api";
import { useProblemOf } from "./language";
import { forgetSession, modePagePath, navigate, rememberSession } from "./router";

export type LiveSession = {
  view: SessionView | null;
  // A failed load or command; a view already loaded stays on the page.
  loadError: string | null;
  send(command: SessionCommand): Promise<SessionView | null>;
};

// `mode` is the Mode of the page showing the Session, which the left bar's button for that Mode leads back to.
export function useSession(sessionId: string, mode: Mode): LiveSession {
  const problemOf = useProblemOf();
  const [view, setView] = useState<SessionView | null>(null);
  // Kept as the error, so its message follows the Language.
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  // How many views have come on the stream. The stream sends views in order, so a view asked for (the first load, or
  // a command's answer) is shown only if none has come since it was asked: one that has is as new or newer. A failed
  // first load is then stale too, and isn't shown.
  const streamed = useRef(0);
  const streamedSince = (asked: number): boolean => streamed.current !== asked;

  useEffect(() => {
    let current = true;
    const asked = streamed.current;
    fetchSessionView(sessionId).then(
      (loaded) => {
        rememberSession(mode, loaded.session.id);
        if (current && !streamedSince(asked)) setView(loaded);
      },
      (error: unknown) => {
        if (streamedSince(asked)) return;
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
        navigate(modePagePath(mode));
        return;
      }
      streamed.current += 1;
      rememberSession(mode, event.data.view.session.id);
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
      const asked = streamed.current;
      try {
        const next = await sendCommand(sessionId, command);
        if (!streamedSince(asked)) setView(next);
        setFailure(null);
        return next;
      } catch (error) {
        setFailure({ error });
        return null;
      }
    },
    [sessionId],
  );

  const loadError = failure === null ? null : problemOf(failure.error);
  return { view, loadError, send };
}
