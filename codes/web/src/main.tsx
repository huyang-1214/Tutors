import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import { App } from "./App";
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
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
