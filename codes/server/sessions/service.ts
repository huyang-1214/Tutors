// SessionService: one ordered command queue per Session, so two quick clicks never race. It keeps each Session's
// busy state and last error (never thrown to the client: the page shows it with Retry) and publishes every new view.
import type { SessionCommand, SessionView } from "../../shared/schemas";
import { RetryWithCommandError, RuleError, SessionNotFoundError } from "../errors";
import type { SessionStore } from "./store";

export type CommandContext = {
  // Shows what Claude is doing, published at once.
  setBusy(message: string): void;
};

export type CommandHandler<C extends SessionCommand = SessionCommand> = (
  sessionId: string,
  command: C,
  context: CommandContext,
) => Promise<void>;

export type ViewListener = (view: SessionView) => void;

export type SessionService = {
  view(sessionId: string): Promise<SessionView>;
  // Queues the command behind the Session's earlier ones and returns the view once it has run.
  run(sessionId: string, command: SessionCommand): Promise<SessionView>;
  // Sends the current view at once, then every new one, in order. Returns the unsubscribe function.
  subscribe(sessionId: string, listener: ViewListener): () => void;
  whenIdle(sessionId: string): Promise<void>;
  // True while any Session has a command queued or running, which a Sessions folder switch must wait for.
  hasQueuedCommands(): boolean;
};

type SessionState = {
  queue: Promise<void>;
  // Views are built one after another, so subscribers never get an older view after a newer one.
  publishing: Promise<void>;
  busy: SessionView["busy"];
  error: SessionView["error"];
  listeners: Set<ViewListener>;
};

export function createSessionService(store: SessionStore, handle: CommandHandler): SessionService {
  // Keyed case-insensitively, as Windows compares folder names.
  const states = new Map<string, SessionState>();
  // Commands queued or running, over every Session.
  let queuedCommands = 0;
  const stateOf = (sessionId: string): SessionState => {
    const key = sessionId.toLowerCase();
    let state = states.get(key);
    if (state === undefined) {
      state = {
        queue: Promise.resolve(),
        publishing: Promise.resolve(),
        busy: null,
        error: null,
        listeners: new Set(),
      };
      states.set(key, state);
    }
    return state;
  };

  const view = async (sessionId: string): Promise<SessionView> => {
    const [session, grill] = await Promise.all([store.read(sessionId), store.readGrill(sessionId)]);
    const { busy, error } = stateOf(sessionId);
    return { session, grill, busy, error };
  };

  const sendView = (sessionId: string, listeners: Iterable<ViewListener>): void => {
    const state = stateOf(sessionId);
    state.publishing = state.publishing
      .then(() => view(sessionId))
      .then(
        (current) => {
          for (const listener of listeners) listener(current);
        },
        (error: unknown) => console.error(error),
      );
  };
  const publish = (sessionId: string): void => {
    const state = stateOf(sessionId);
    if (state.listeners.size > 0) sendView(sessionId, state.listeners);
  };

  const execute = async (sessionId: string, command: SessionCommand): Promise<void> => {
    const state = stateOf(sessionId);
    const previousError = state.error;
    state.error = null;
    try {
      await handle(sessionId, command, {
        setBusy(message) {
          state.busy = { command, message };
          publish(sessionId);
        },
      });
    } catch (error) {
      // A command the Session doesn't allow changed nothing: the client is told at once, and the view stays as it was.
      if (error instanceof RuleError) state.error = previousError;
      if (error instanceof SessionNotFoundError || error instanceof RuleError) throw error;
      console.error(error);
      state.error = {
        command: error instanceof RetryWithCommandError ? error.command : command,
        message: error instanceof Error ? error.message : String(error),
      };
    } finally {
      state.busy = null;
    }
    publish(sessionId);
  };

  return {
    view,

    async run(sessionId, command) {
      const state = stateOf(sessionId);
      queuedCommands++;
      const done = state.queue.then(() => execute(sessionId, command)).finally(() => queuedCommands--);
      state.queue = done.catch(() => {});
      await done;
      return view(sessionId);
    },

    hasQueuedCommands: () => queuedCommands > 0,

    subscribe(sessionId, listener) {
      const state = stateOf(sessionId);
      state.listeners.add(listener);
      sendView(sessionId, [listener]);
      return () => state.listeners.delete(listener);
    },

    async whenIdle(sessionId) {
      const state = stateOf(sessionId);
      let queue: Promise<void>;
      do {
        queue = state.queue;
        await queue;
      } while (queue !== state.queue);
      await state.publishing;
    },
  };
}
