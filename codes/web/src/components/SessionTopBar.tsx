import { useRef, useState, type ReactElement, type ReactNode } from "react";
import type { Model, Session, SessionCommand } from "../../../shared/schemas";
import { navigate } from "../router";
import { useDarkMode } from "../useDarkMode";
import { ModelSelect } from "./ModelSelect";

// The bar on every Session screen, with the screen's own buttons on the right, then the model select and the theme
// toggle. Rename, Start over and Copy arrive with their tickets.
export function SessionTopBar({
  session,
  subtitle,
  send,
  children,
}: {
  session: Session;
  subtitle: string;
  send: (command: SessionCommand) => unknown;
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

  return (
    <header className="session-top-bar">
      <button type="button" className="link-button" title="Back to Grill home" onClick={() => navigate("/")}>
        ← Grill
      </button>
      <span className="session-title" title={`🔒 Directions: ${directions}`}>
        {session.title} <span className="muted">· {subtitle}</span>
      </span>
      <div className="top-bar-actions">
        {children}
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
