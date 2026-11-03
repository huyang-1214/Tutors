import type { ReactElement } from "react";
import { AppNavigator } from "./components/AppNavigator";
import { useRoute } from "./router";
import { HomePage } from "./screens/HomePage";
import { LearnPage } from "./screens/LearnPage";
import { ModePage } from "./screens/ModePage";
import { SessionPage } from "./screens/SessionPage";
import { SettingsPage } from "./screens/SettingsPage";
import { useDarkMode } from "./useDarkMode";

export function App(): ReactElement {
  const [dark] = useDarkMode();
  const route = useRoute();
  return (
    <div className={dark ? "app dark" : "app"}>
      <AppNavigator />
      <main className="app-content">
        {route.page === "home" ? (
          // A new key per copied Session, so the form starts over from that Session's prefill.
          <HomePage key={route.copyFrom ?? "new"} copyFrom={route.copyFrom} />
        ) : route.page === "settings" ? (
          <SettingsPage />
        ) : route.page === "modePage" ? (
          <ModePage key={route.mode} mode={route.mode} />
        ) : route.mode === "learn" ? (
          <LearnPage key={route.sessionId} sessionId={route.sessionId} ideaId={route.ideaId} />
        ) : (
          <SessionPage key={route.sessionId} sessionId={route.sessionId} />
        )}
      </main>
    </div>
  );
}
