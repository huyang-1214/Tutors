import type { ReactElement } from "react";
import type { Mode } from "../../../shared/schemas";
import { useStrings } from "../language";
import { modeButtonPath, navigate, settingsPath, useRoute, welcomePath } from "../router";
import { useDarkMode } from "../useDarkMode";

const modes: readonly Mode[] = ["learn", "grill"];

// The left bar: the title and Home, both opening the Welcome page, a button per Mode, the current one active, then the
// theme toggle and Settings.
export function AppNavigator(): ReactElement {
  const [dark, setDark] = useDarkMode();
  const route = useRoute();
  const strings = useStrings().shell;
  const modeButtons: Record<Mode, { label: string; title: string }> = {
    learn: { label: strings.learnButton, title: strings.learnButtonTitle },
    grill: { label: strings.grillButton, title: strings.grillButtonTitle },
  };
  const navButton = (active: boolean): string => (active ? "nav-button active" : "nav-button");
  return (
    <nav className="app-navigator">
      <button type="button" className="app-title" onClick={() => navigate(welcomePath)}>
        Tutors
      </button>
      <button type="button" className={navButton(route.page === "welcome")} onClick={() => navigate(welcomePath)}>
        {strings.homeButton}
      </button>
      {modes.map((mode) => (
        <button
          key={mode}
          type="button"
          className={navButton(route.mode === mode)}
          title={modeButtons[mode].title}
          onClick={() => navigate(modeButtonPath(mode, route))}
        >
          {modeButtons[mode].label}
        </button>
      ))}
      <div className="nav-bottom">
        <button type="button" className="nav-button" onClick={() => setDark(!dark)}>
          {dark ? strings.lightMode : strings.darkMode}
        </button>
        <button type="button" className={navButton(route.page === "settings")} onClick={() => navigate(settingsPath)}>
          {strings.settingsButton}
        </button>
      </div>
    </nav>
  );
}
