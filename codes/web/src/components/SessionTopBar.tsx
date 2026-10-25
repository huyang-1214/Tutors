import { useRef, useState, type ReactElement, type ReactNode } from "react";
import type { Mode, Model, Session, SessionView } from "../../../shared/schemas";
import { maxSessionNameLength } from "../../../shared/sessionName";
import { copyPagePath, homePath, navigate, sessionPagePath } from "../router";
import { useDarkMode } from "../useDarkMode";
import type { LiveSession } from "../useSession";
import { ModelSelect } from "./ModelSelect";

// What the top bar sends a command with: it resolves with the new view, or null when the server refused the command
// or didn't respond.
type Send = LiveSession["send"];

const otherMode = {
  grill: { mode: "learn", label: "📘 Learn", title: "Learn: lessons on your documents" },
  learn: { mode: "grill", label: "🔥 Grill", title: "Grill: questions until you understand" },
} as const;

// The bar on every Session screen of `mode`: "← <Mode>" home and "✏ Rename" by the title; on the right the screen's
// own buttons, the switch to the other Mode, "↺ Start over" (both passed in by the screens), "⧉ Copy as new session",
// then the model select and the theme toggle.
export function SessionTopBar({
  mode,
  session,
  busy,
  subtitle,
  send,
  startOver,
  children,
}: {
  mode: Mode;
  session: Session;
  busy: SessionView["busy"];
  subtitle: string;
  send: Send;
  startOver?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  const [dark, setDark] = useDarkMode();
  // The model last picked, shown until its switch is through: the server queues it behind any running command.
  const [chosen, setChosen] = useState<Model | null>(null);
  const choices = useRef(0);
  const directions = session.directions.trim() === "" ? "(none)" : session.directions;

  // Once the latest switch is through (or failed), the Session's own model shows again.
  const switchModel = async (model: Model): Promise<void> => {
    const choice = ++choices.current;
    setChosen(model);
    await send({ type: "setModel", model });
    if (choice === choices.current) setChosen(null);
  };

  const modeName = mode === "grill" ? "Grill" : "Learn";
  const other = otherMode[mode];
  return (
    <header className="session-top-bar">
      <button
        type="button"
        className="link-button"
        title={`Back to ${modeName} home`}
        onClick={() => navigate(homePath(mode))}
      >
        ← {modeName}
      </button>
      <RenameTitle session={session} busy={busy} send={send}>
        <span className="session-title" title={`🔒 Directions: ${directions}`}>
          {session.title} <span className="muted">· {subtitle}</span>
        </span>
      </RenameTitle>
      <div className="top-bar-actions">
        {children}
        <button
          type="button"
          className="link-button"
          title={other.title}
          onClick={() => navigate(sessionPagePath(session.id, other.mode))}
        >
          {other.label}
        </button>
        {startOver}
        <button type="button" className="link-button" onClick={() => navigate(copyPagePath(session.id, mode))}>
          ⧉ Copy as new session
        </button>
        <ModelSelect value={chosen ?? session.model} onChange={(model) => void switchModel(model)} />
        <button
          type="button"
          className="link-button"
          title={dark ? "Light mode" : "Dark mode"}
          onClick={() => setDark(!dark)}
        >
          {dark ? "☀️" : "🌙"}
        </button>
      </div>
    </header>
  );
}

// The title with "✏ Rename" beside it, or the inline input that changes it. The input stays open until the server
// takes the new title, so a refused one loses nothing; an unchanged title sends nothing.
function RenameTitle({
  session,
  busy,
  send,
  children,
}: {
  session: Session;
  busy: SessionView["busy"];
  send: Send;
  children: ReactNode;
}): ReactElement {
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
