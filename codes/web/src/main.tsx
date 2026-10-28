import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import type { Language } from "../../shared/schemas";
import { fetchSettings } from "./api";
import { App } from "./App";
import { LanguageProvider } from "./language";
import { applyTextSize, storedTextSize } from "./textSize";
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
// Nothing renders until the Language and the Text size are known (a local call), so the first paint is already in
// them; the browser's copy of the Text size stands in until then. A server that doesn't answer means English and that
// copy; the home then says it couldn't reach the server.
applyTextSize(storedTextSize());
void fetchSettings()
  .then(({ language, textSize }) => {
    applyTextSize(textSize);
    return language;
  })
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
