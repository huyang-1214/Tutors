import { useState, type ReactElement } from "react";
import type { GrillProgress, LearnProgress, Mode, SessionView } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";
import { Dialog } from "./Dialog";

// What each Mode's Start over keeps and deletes, and the command that does it.
const startOvers = {
  grill: {
    title: "↺ Start Grill over?",
    kept: "documents, directions, key ideas and glossary, and everything in Learn.",
    deleted:
      "every round, answer, hint, verdict and Side question, the summary (summary.md) and the Claude conversation. Every key idea goes back to unseen, Warm-up.",
    command: { type: "startOver" },
  },
  learn: {
    title: "↺ Start Learn over?",
    kept: "documents, directions, key ideas, glossary and your notes for Claude, and everything in Grill.",
    deleted:
      "every lesson and its file, your quiz answers, the reference sheets, the Side questions and Learn's Claude conversation.",
    command: { type: "learnStartOver" },
  },
} as const;

// "↺ Start over" in the Session top bar of `mode`, shown once that Mode has progress, and the dialog confirming it.
// It stays pressable while Claude works: cancelling that work is part of what it does.
export function StartOverButton({
  mode = "grill",
  view,
  send,
}: {
  mode?: Mode;
  view: SessionView;
  send: LiveSession["send"];
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  const progress = mode === "grill" ? view.grill : view.learn;
  if (progress === null || !hasProgress(progress)) return null;
  const startOver = startOvers[mode];
  return (
    <>
      <button type="button" className="link-button" onClick={() => setOpen(true)}>
        ↺ Start over
      </button>
      {open && (
        <Dialog title={startOver.title} onCancel={() => setOpen(false)}>
          <p>
            <strong>Kept:</strong> {startOver.kept}
          </p>
          <p>
            <strong>Deleted:</strong> {startOver.deleted}
          </p>
          <p>
            Same session and folder; you go back to the Briefing without a new Claude call. To keep this progress, use ⧉
            Copy as new session instead.
          </p>
          <div className="dialog-actions">
            <button type="button" className="link-button" autoFocus onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="danger-button"
              onClick={() => {
                setOpen(false);
                void send(startOver.command);
              }}
            >
              ↺ Start over
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

// Progress is anything Start over would delete: past the Briefing, or a Side question asked at it.
function hasProgress(progress: GrillProgress | LearnProgress): boolean {
  return progress.stage !== "briefing" || progress.sideQuestions.length > 0;
}
