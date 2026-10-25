import { useEffect, useId, useState, type ReactElement } from "react";
import type { GrillProgress, SessionCommand, SessionView } from "../../../shared/schemas";

// "↺ Start over" in the Session top bar, shown once Grill has progress, and the dialog confirming it. It stays
// pressable while Claude works: cancelling that work is part of what it does.
export function StartOverButton({
  view,
  send,
}: {
  view: SessionView;
  send: (command: SessionCommand) => unknown;
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  if (view.grill === null || !hasProgress(view.grill)) return null;
  return (
    <>
      <button type="button" className="link-button" onClick={() => setOpen(true)}>
        ↺ Start over
      </button>
      {open && (
        <StartOverDialog
          onCancel={() => setOpen(false)}
          onConfirm={() => {
            setOpen(false);
            void send({ type: "startOver" });
          }}
        />
      )}
    </>
  );
}

// Progress is anything Start over would delete: a Round, or a Side question asked at the Briefing.
function hasProgress(grill: GrillProgress): boolean {
  return grill.stage !== "briefing" || grill.sideQuestions.length > 0;
}

// What Start over keeps and deletes. Escape or a click outside cancels.
function StartOverDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }): ReactElement {
  const titleId = useId();
  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", cancelOnEscape);
    return () => window.removeEventListener("keydown", cancelOnEscape);
  }, [onCancel]);

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>↺ Start Grill over?</h2>
        <p>
          <strong>Kept:</strong> documents, directions, key ideas and glossary.
        </p>
        <p>
          <strong>Deleted:</strong> every round, answer, hint, verdict and Side question, the summary (summary.md) and
          the Claude conversation. Every key idea goes back to unseen, Warm-up.
        </p>
        <p>
          Same session and folder; you go back to the Briefing without a new Claude call. To keep this progress, use ⧉
          Copy as new session instead.
        </p>
        <div className="dialog-actions">
          <button type="button" className="link-button" autoFocus onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="danger-button" onClick={onConfirm}>
            ↺ Start over
          </button>
        </div>
      </div>
    </div>
  );
}
