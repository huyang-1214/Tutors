import type { ReactElement } from "react";
import { AppNavigator } from "./components/AppNavigator";
import { useRoute } from "./router";
import { HomePage } from "./screens/HomePage";
import { SessionPage } from "./screens/SessionPage";
import { useDarkMode } from "./useDarkMode";

export function App(): ReactElement {
  const [dark] = useDarkMode();
  const route = useRoute();
  return (
    <div className={dark ? "app dark" : "app"}>
      <AppNavigator route={route} />
      <main className="app-content">
        {route.page === "session" ? (
          <SessionPage key={route.sessionId} sessionId={route.sessionId} />
        ) : (
          <HomePage key="grill-new" />
        )}
      </main>
    </div>
  );
}
