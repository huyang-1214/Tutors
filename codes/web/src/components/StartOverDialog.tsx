import { useState, type ReactElement } from "react";
import type { GrillProgress, LearnProgress, Mode, SessionCommand, SessionView } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { Dialog } from "./Dialog";

// The command that does each Mode's Start over; what it keeps and deletes is in `shell.startOver`.
const startOverCommands: Record<Mode, SessionCommand> = {
  grill: { type: "startOver" },
  learn: { type: "learnStartOver" },
};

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
  const { shell } = useStrings();
  const strings = shell.startOver;
  const [open, setOpen] = useState(false);
  const progress = mode === "grill" ? view.grill : view.learn;
  if (progress === null || !hasProgress(progress)) return null;
  return (
    <>
      <button type="button" className="link-button" onClick={() => setOpen(true)}>
        {strings.button}
      </button>
      {open && (
        <Dialog title={strings.titles[mode]} onCancel={() => setOpen(false)}>
          <p>
            <strong>{strings.keptLabel}</strong> {strings.kept[mode]}
          </p>
          <p>
            <strong>{strings.deletedLabel}</strong> {strings.deleted[mode]}
          </p>
          <p>{strings.same}</p>
          <div className="dialog-actions">
            <button type="button" className="link-button" autoFocus onClick={() => setOpen(false)}>
              {shell.cancel}
            </button>
            <button
              type="button"
              className="danger-button"
              onClick={() => {
                setOpen(false);
                void send(startOverCommands[mode]);
              }}
            >
              {strings.button}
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
