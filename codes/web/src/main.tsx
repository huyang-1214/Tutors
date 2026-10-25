import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import type { Language } from "../../shared/schemas";
import { fetchSettings } from "./api";
import { App } from "./App";
import { LanguageProvider } from "./language";
import "./styles.css";

// A file dropped anywhere but the drop box must never open in the browser and replace the app.
// The drop box sets its own drop effect after this runs, so only it shows the copy cursor.
const refuseDrop = (event: DragEvent): void => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
};
window.addEventListener("dragenter", refuseDrop, { capture: true });
window.addEventListener("dragover", refuseDrop, { capture: true });
window.addEventListener("drop", refuseDrop, { capture: true });

const root = document.getElementById("root");
if (!root) throw new Error("No #root element in index.html");
// Nothing renders until the Language is known (a local call), so the first paint is already in it. A server that
// doesn't answer means English; the home then says it couldn't reach the server.
void fetchSettings()
  .then(({ language }) => language)
  .catch((): Language => "en")
  .then((language) =>
    createRoot(root).render(
      <StrictMode>
        <LanguageProvider initial={language}>
          <App />
        </LanguageProvider>
      </StrictMode>,
    ),
  );
