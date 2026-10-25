import type { ReactElement } from "react";
import type { Mode } from "../../../shared/schemas";
import { modeButtonPath, navigate, useRoute } from "../router";
import { useDarkMode } from "../useDarkMode";

const modeButtons: { mode: Mode; label: string; title: string }[] = [
  { mode: "learn", label: "📘 Learn", title: "Learn: lessons on your documents" },
  { mode: "grill", label: "🔥 Grill", title: "Grill: questions until you understand" },
];

// The left bar: a button per Mode, the current one active.
export function AppNavigator(): ReactElement {
  const [dark, setDark] = useDarkMode();
  const route = useRoute();
  return (
    <nav className="app-navigator">
      <div className="app-title">Tutors</div>
      {modeButtons.map(({ mode, label, title }) => (
        <button
          key={mode}
          type="button"
          className={route.mode === mode ? "nav-button active" : "nav-button"}
          title={title}
          onClick={() => navigate(modeButtonPath(mode, route))}
        >
          {label}
        </button>
      ))}
      <div className="nav-bottom">
        <button type="button" className="nav-button" onClick={() => setDark(!dark)}>
          {dark ? "☀️ Light mode" : "🌙 Dark mode"}
        </button>
        <button type="button" className="nav-button" disabled title="Settings (coming later)">
          ⚙️ Settings
        </button>
      </div>
    </nav>
  );
}
