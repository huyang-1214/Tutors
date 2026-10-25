// A Session's view, kept live: loaded once, then replaced by every view on the Session events stream.
import { useCallback, useEffect, useState } from "react";
import { sessionEventSchema, type SessionCommand, type SessionView } from "../../shared/schemas";
import { ApiError, fetchSessionView, sendCommand, sessionEventsPath } from "./api";
import { forgetSession, navigate, rememberSession } from "./router";

export type LiveSession = {
  view: SessionView | null;
  // A failed load or command; a view already loaded stays on the page.
  loadError: string | null;
  send(command: SessionCommand): Promise<SessionView | null>;
};

const problemOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "The server didn't respond.";

export function useSession(sessionId: string): LiveSession {
  const [view, setView] = useState<SessionView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchSessionView(sessionId).then(
      (loaded) => {
        rememberSession("grill", loaded.session.id);
        if (current) setView(loaded);
      },
      (error: unknown) => {
        forgetSession(sessionId);
        if (current) setLoadError(problemOf(error));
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
        navigate("/");
        return;
      }
      setView(event.data.view);
      setLoadError(null);
    };
    return () => {
      current = false;
      events.close();
    };
  }, [sessionId]);

  const send = useCallback(
    async (command: SessionCommand): Promise<SessionView | null> => {
      try {
        const next = await sendCommand(sessionId, command);
        setView(next);
        setLoadError(null);
        return next;
      } catch (error) {
        setLoadError(problemOf(error));
        return null;
      }
    },
    [sessionId],
  );

  return { view, loadError, send };
}
