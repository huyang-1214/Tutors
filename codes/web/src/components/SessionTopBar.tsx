import { useCallback, useRef, useState, type ReactElement, type ReactNode } from "react";
import { maxDirectionsLength, type Mode, type Model, type Session, type SessionView } from "../../../shared/schemas";
import { maxSessionNameLength } from "../../../shared/sessionName";
import { useStrings } from "../language";
import { copyPagePath, modePagePath, navigate, sessionPagePath } from "../router";
import { useDarkMode } from "../useDarkMode";
import type { LiveSession } from "../useSession";
import { Dialog } from "./Dialog";
import { ModelSelect } from "./ModelSelect";

// What the top bar sends a command with: it resolves with the new view, or null when the server refused the command
// or didn't respond.
type Send = LiveSession["send"];

const otherModes = { grill: "learn", learn: "grill" } as const satisfies Record<Mode, Mode>;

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
  const strings = useStrings().shell;
  const [dark, setDark] = useDarkMode();
  // The model last picked, shown until its switch is through: the server queues it behind any running command.
  const [chosen, setChosen] = useState<Model | null>(null);
  const choices = useRef(0);
  const directions = session.directions.trim() === "" ? strings.noDirections : session.directions;

  // Once the latest switch is through (or failed), the Session's own model shows again.
  const switchModel = async (model: Model): Promise<void> => {
    const choice = ++choices.current;
    setChosen(model);
    await send({ type: "setModel", model });
    if (choice === choices.current) setChosen(null);
  };

  const modeName = strings.modeNames[mode];
  const other = otherModes[mode];
  return (
    <header className="session-top-bar">
      <button
        type="button"
        className="link-button"
        title={strings.backToModeTitle(modeName)}
        onClick={() => navigate(modePagePath(mode))}
      >
        {strings.backToMode(modeName)}
      </button>
      <RenameTitle session={session} busy={busy} send={send}>
        <span className="session-title" title={strings.directionsTitle(directions)}>
          {session.title} <span className="muted">· {subtitle}</span>
        </span>
      </RenameTitle>
      <EditDirections session={session} busy={busy} send={send} />
      <div className="top-bar-actions">
        {children}
        <button
          type="button"
          className="link-button"
          title={other === "learn" ? strings.learnButtonTitle : strings.grillButtonTitle}
          onClick={() => navigate(sessionPagePath(session.id, other))}
        >
          {other === "learn" ? strings.learnButton : strings.grillButton}
        </button>
        {startOver}
        <button type="button" className="link-button" onClick={() => navigate(copyPagePath(session.id))}>
          {strings.copyAsNewSession}
        </button>
        <ModelSelect value={chosen ?? session.model} onChange={(model) => void switchModel(model)} />
        <button
          type="button"
          className="link-button"
          title={dark ? strings.lightModeTitle : strings.darkModeTitle}
          onClick={() => setDark(!dark)}
        >
          {dark ? "☀️" : "🌙"}
        </button>
      </div>
    </header>
  );
}

// "✏ Directions" by "✏ Rename", and the editor it opens on the current Directions. Like the title's input, it stays
// open until the server takes the new text, which waits behind any running Claude call; unchanged text sends nothing.
function EditDirections({
  session,
  busy,
  send,
}: {
  session: Session;
  busy: SessionView["busy"];
  send: Send;
}): ReactElement {
  const strings = useStrings().shell;
  const [directions, setDirections] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const close = useCallback(() => setDirections(null), []);

  const canSave = busy === null && !saving;
  async function save() {
    if (!canSave || directions === null) return;
    if (directions.trim() === session.directions.trim()) {
      close();
      return;
    }
    setSaving(true);
    const next = await send({ type: "setDirections", directions });
    setSaving(false);
    if (next !== null) close();
  }

  return (
    <>
      <button
        type="button"
        className="link-button"
        title={strings.editDirectionsTitle}
        onClick={() => setDirections(session.directions)}
      >
        {strings.editDirections}
      </button>
      {directions !== null && (
        <Dialog title={strings.directionsHeading} onCancel={close}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <p className="muted">{strings.directionsHelp}</p>
            <textarea
              className="text-input"
              aria-label={strings.directionsHeading}
              autoFocus
              rows={6}
              maxLength={maxDirectionsLength}
              value={directions}
              onChange={(event) => setDirections(event.target.value)}
            />
            <div className="dialog-actions">
              <button type="button" className="link-button" onClick={close}>
                {strings.cancel}
              </button>
              <button type="submit" className="primary-button" disabled={!canSave}>
                {strings.save}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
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
  const strings = useStrings().shell;
  const [title, setTitle] = useState<string | null>(null);

  if (title === null) {
    return (
      <>
        {children}
        <button
          type="button"
          className="link-button"
          title={strings.renameTitle(session.id)}
          onClick={() => setTitle(session.title)}
        >
          {strings.rename}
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
        aria-label={strings.sessionTitle}
        autoFocus
        maxLength={maxSessionNameLength}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setTitle(null);
        }}
      />
      <button type="button" className="link-button" onClick={() => setTitle(null)}>
        {strings.cancel}
      </button>
      <button type="submit" className="primary-button" disabled={!canSave}>
        {strings.save}
      </button>
    </form>
  );
}
