// SessionService: one ordered command queue per Session, so two quick clicks never race. It keeps each Session's
// busy state and its Mode's last error (never thrown to the client: the page shows it with Retry), cancels commands (Start over
// cancels its own Mode's, Delete cancels all) and publishes every new view, or that the Session was removed.
import { grillAsShown } from "../../shared/grillLimits";
import { modeOfCommand, modesWorkedFor, modeStartedOverBy } from "../../shared/modes";
import type { Language, Mode, SessionCommand, SessionEvent, SessionView } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { translationOffer } from "../../shared/translationPieces";
import { overlayRecords } from "../../shared/translations";
import { FilesNotWrittenError, RetryWithCommandError, RuleError, SessionNotFoundError } from "../errors";
import type { SessionStore } from "./store";

type BusyProgress = NonNullable<NonNullable<SessionView["busy"]>["progress"]>;

export type CommandContext = {
  // Shows what Claude is doing, published at once; `progress` for work done in counted steps.
  setBusy(message: string, progress?: BusyProgress): void;
  // Aborted when the command is cancelled: every Claude call the command makes is given it.
  signal: AbortSignal;
  // Says which Modes the command works for from now on, whose Start over cancels it (`modesWorkedFor` until then):
  // translateSession, piece by piece. A Start over of one of them queued meanwhile cancels it at once.
  workingFor(modes: readonly Mode[]): void;
};

export type CommandHandler<C extends SessionCommand = SessionCommand> = (
  sessionId: string,
  command: C,
  context: CommandContext,
) => Promise<void>;

// Gets every new view, or `removed` once the Session is deleted, after which nothing more comes.
export type SessionListener = (event: SessionEvent) => void;

export type SessionService = {
  view(sessionId: string): Promise<SessionView>;
  // Queues the command behind the Session's earlier ones and returns the view once it has run (or was cancelled).
  run(sessionId: string, command: SessionCommand): Promise<SessionView>;
  // Cancels the Session's queued and running commands that `which` picks, every one by default: a queued one never
  // runs and a running one's Claude call is aborted. A cancelled command is never an error.
  cancel(sessionId: string, which?: (command: SessionCommand) => boolean): void;
  // Sends the current view at once, then every new one, in order. Returns the unsubscribe function.
  subscribe(sessionId: string, listener: SessionListener): () => void;
  whenIdle(sessionId: string): Promise<void>;
  // True while any Session has a command queued or running, which a Sessions folder switch must wait for.
  hasQueuedCommands(): boolean;
  // Deletes the Session once every command of its is cancelled and has stopped, then tells its subscribers.
  remove(sessionId: string, options: { deleteFolder: boolean }): Promise<void>;
};

// A command queued or running, with what cancels it and the Modes whose Start over does.
type PendingCommand = { command: SessionCommand; controller: AbortController; workingFor: readonly Mode[] };

type SessionState = {
  queue: Promise<void>;
  // Views are built one after another, so subscribers never get an older view after a newer one.
  publishing: Promise<void>;
  busy: SessionView["busy"];
  error: SessionView["error"];
  listeners: Set<SessionListener>;
  pending: Set<PendingCommand>;
  // Set while the Session is being deleted: a command sent meanwhile is cancelled at once.
  removal: Promise<void> | null;
};

// A shared command (Briefing edits, title, glossary, Notes) calls no Claude, so the error shown stays with its Retry:
// renaming the Session, say, before retrying. Its own failure is answered to the request instead, never shown in its
// place. A Mode's command replaces the shown error, as does its own failure; so does translateSession, the shared
// command that calls Claude, whose failure both Modes' pages show, and writeFiles, the Retry of a save whose files
// weren't written.
const keepsShownError = (command: SessionCommand): boolean =>
  modeOfCommand(command) === "shared" && command.type !== "translateSession" && command.type !== "writeFiles";

// `language` is read whenever a view is built, and whenever a Session is opened, to bring its saved files into it.
export function createSessionService(
  store: SessionStore,
  handle: CommandHandler,
  language: () => Language,
): SessionService {
  // Keyed case-insensitively, as Windows compares folder names.
  const states = new Map<string, SessionState>();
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
        pending: new Set(),
        removal: null,
      };
      states.set(key, state);
    }
    return state;
  };

  // The records as shown in the current Language, with the offer to translate what has no version in it. An open
  // choice Question goes without its answer.
  const view = async (sessionId: string): Promise<SessionView> => {
    const [session, grill, learn] = await Promise.all([
      store.readLive(sessionId),
      store.readGrill(sessionId),
      store.readLearn(sessionId),
    ]);
    const records = { session, grill, learn };
    const shownIn = language();
    const { busy, error } = stateOf(sessionId);
    const shown = overlayRecords(records, shownIn);
    return {
      ...shown,
      grill: shown.grill === null ? null : grillAsShown(shown.grill),
      translation: translationOffer(records, shownIn),
      busy,
      error,
    };
  };

  const sendView = (sessionId: string, listeners: Iterable<SessionListener>): void => {
    const state = stateOf(sessionId);
    state.publishing = state.publishing
      .then(() => view(sessionId))
      .then(
        (current) => {
          for (const listener of listeners) listener({ type: "view", view: current });
        },
        (error: unknown) => console.error(error),
      );
  };
  const publish = (sessionId: string): void => {
    const state = stateOf(sessionId);
    if (state.listeners.size > 0) sendView(sessionId, state.listeners);
  };

  const cancel = (sessionId: string, which: (command: SessionCommand) => boolean = () => true): void => {
    for (const pending of stateOf(sessionId).pending) {
      if (which(pending.command)) pending.controller.abort();
    }
  };

  const whenIdle = async (sessionId: string): Promise<void> => {
    const state = stateOf(sessionId);
    let queue: Promise<void>;
    do {
      queue = state.queue;
      await queue;
    } while (queue !== state.queue);
    await state.publishing;
  };

  const execute = async (sessionId: string, pending: PendingCommand): Promise<void> => {
    const state = stateOf(sessionId);
    const { command } = pending;
    const { signal } = pending.controller;
    // Cancelled while it waited: it never runs.
    if (signal.aborted) {
      state.pending.delete(pending);
      return;
    }
    const previousError = state.error;
    if (!keepsShownError(command)) state.error = null;
    try {
      await store.readLive(sessionId);
      await handle(sessionId, command, {
        setBusy(message, progress) {
          state.busy = progress === undefined ? { command, message } : { command, message, progress };
          publish(sessionId);
        },
        signal,
        workingFor(modes) {
          pending.workingFor = modes;
          // Every other pending command was queued after this one.
          const startedOver = [...state.pending].some((other) => {
            const mode = modeStartedOverBy(other.command);
            return other !== pending && !other.controller.signal.aborted && mode !== null && modes.includes(mode);
          });
          if (startedOver) pending.controller.abort();
        },
      });
    } catch (error) {
      // A cancelled command's failure is the cancellation itself, not an error: what it had left to do is dropped.
      if (!signal.aborted) {
        // A command the Session doesn't allow changed nothing: the client is told at once, and the view stays as it was.
        if (error instanceof RuleError) state.error = previousError;
        // These are answered to the request; a shared command's failure leaves the shown error as it was.
        const answered = error instanceof SessionNotFoundError || error instanceof RuleError;
        if (answered || keepsShownError(command)) throw error;
        console.error(error);
        state.error =
          // The work is saved: Retry only writes the files.
          error instanceof FilesNotWrittenError
            ? { command: { type: "writeFiles" }, message: stringsFor(language()).server.filesNotWritten(error.message) }
            : {
                command: error instanceof RetryWithCommandError ? error.command : command,
                message: error instanceof Error ? error.message : String(error),
              };
      }
    } finally {
      state.busy = null;
      state.pending.delete(pending);
    }
    publish(sessionId);
  };

  return {
    view,

    async run(sessionId, command) {
      const state = stateOf(sessionId);
      const startedOver = modeStartedOverBy(command);
      if (startedOver !== null) {
        for (const other of state.pending) {
          if (other.workingFor.includes(startedOver)) other.controller.abort();
        }
      }
      const pending: PendingCommand = {
        command,
        controller: new AbortController(),
        workingFor: modesWorkedFor(command),
      };
      if (state.removal !== null) pending.controller.abort();
      state.pending.add(pending);
      const done = state.queue.then(() => execute(sessionId, pending));
      state.queue = done.catch(() => {});
      await done;
      // A command cancelled by a Delete is answered once the Session is gone: as not found.
      await state.removal?.catch(() => {});
      return view(sessionId);
    },

    cancel,

    hasQueuedCommands: () => [...states.values()].some(({ pending }) => pending.size > 0),

    // Opening the Session brings its saved pages and Summary file into the current Language, once its commands so far
    // have run (they write those files too).
    subscribe(sessionId, listener) {
      const state = stateOf(sessionId);
      state.listeners.add(listener);
      sendView(sessionId, [listener]);
      state.queue = state.queue
        .then(() => store.renderFilesInLanguage(sessionId))
        .catch((error: unknown) => {
          if (!(error instanceof SessionNotFoundError)) console.error(error);
        });
      return () => state.listeners.delete(listener);
    },

    whenIdle,

    async remove(sessionId, options) {
      const state = stateOf(sessionId);
      const removal = (async () => {
        // Nothing the Session's commands still had to do may write into it once it is removed.
        cancel(sessionId);
        await whenIdle(sessionId);
        await store.remove(sessionId, options);
      })();
      state.removal = removal;
      try {
        await removal;
      } finally {
        state.removal = null;
      }
      for (const listener of state.listeners) listener({ type: "removed" });
      state.listeners.clear();
      // A deleted folder's name is free again: a new Session given it starts with no old error.
      if (options.deleteFolder) states.delete(sessionId.toLowerCase());
    },
  };
}
