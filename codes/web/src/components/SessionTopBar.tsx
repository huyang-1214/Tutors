import { useState, type ReactElement, type ReactNode } from "react";
import type { SessionCommand, SessionView } from "../../../shared/schemas";
import { maxSessionNameLength } from "../../../shared/sessionName";
import { navigate } from "../router";

// The bar on every Session screen, with the screen's own buttons on the right. "✏ Rename" sits by the title; Start
// over, Copy and the model switch arrive with their tickets.
export function SessionTopBar({
  view,
  send,
  subtitle,
  children,
}: {
  view: SessionView;
  send: (command: SessionCommand) => Promise<SessionView | null>;
  subtitle: string;
  children?: ReactNode;
}): ReactElement {
  const { session } = view;
  const directions = session.directions.trim() === "" ? "(none)" : session.directions;
  return (
    <header className="session-top-bar">
      <button type="button" className="link-button" title="Back to Grill home" onClick={() => navigate("/")}>
        ← Grill
      </button>
      <RenameTitle view={view} send={send}>
        <span className="session-title" title={`🔒 Directions: ${directions}`}>
          {session.title} <span className="muted">· {subtitle}</span>
        </span>
      </RenameTitle>
      {children !== undefined && <div className="top-bar-actions">{children}</div>}
    </header>
  );
}

// The title with "✏ Rename" beside it, or the inline input that changes it. The input stays open until the server
// takes the new title, so a refused one loses nothing; an unchanged title sends nothing.
function RenameTitle({
  view,
  send,
  children,
}: {
  view: SessionView;
  send: (command: SessionCommand) => Promise<SessionView | null>;
  children: ReactNode;
}): ReactElement {
  const { session, busy } = view;
  const [title, setTitle] = useState<string | null>(null);

  if (title === null) {
    return (
      <>
        {children}
        <button
          type="button"
          className="link-button"
          title={`Change the name shown in the app; the folder keeps its name (${session.id})`}
          onClick={() => setTitle(session.title)}
        >
          ✏ Rename
        </button>
      </>
    );
  }

  const canSave = busy === null && title.trim() !== "";
  async function save() {
    if (!canSave || title === null) return;
    if (title.trim() === session.title) {
      setTitle(null);
      return;
    }
    const next = await send({ type: "renameSession", title });
    if (next !== null) setTitle(null);
  }

  return (
    <form
      className="rename-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <input
        className="text-input"
        aria-label="Session title"
        autoFocus
        maxLength={maxSessionNameLength}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setTitle(null);
        }}
      />
      <button type="button" className="link-button" onClick={() => setTitle(null)}>
        Cancel
      </button>
      <button type="submit" className="primary-button" disabled={!canSave}>
        Save
      </button>
    </form>
  );
}
