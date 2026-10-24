import type { ReactElement } from "react";
import { AppNavigator } from "./components/AppNavigator";
import { HomePage } from "./screens/HomePage";
import { useDarkMode } from "./useDarkMode";

export function App(): ReactElement {
  const [dark] = useDarkMode();
  return (
    <div className={dark ? "app dark" : "app"}>
      <AppNavigator />
      <main className="app-content">
        <HomePage />
      </main>
    </div>
  );
}
