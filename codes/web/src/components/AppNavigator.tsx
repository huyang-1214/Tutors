import type { ReactElement } from "react";
import { modeButtonPath, navigate, type Route } from "../router";
import { useDarkMode } from "../useDarkMode";

// The left bar. Learn's button arrives with the Learn spec.
export function AppNavigator({ route }: { route: Route }): ReactElement {
  const [dark, setDark] = useDarkMode();
  return (
    <nav className="app-navigator">
      <div className="app-title">Tutors</div>
      <button
        type="button"
        className="nav-button active"
        title="Grill: questions until you understand"
        onClick={() => navigate(modeButtonPath("grill", route))}
      >
        🔥 Grill
      </button>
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
