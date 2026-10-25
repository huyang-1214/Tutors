import type { ReactElement } from "react";
import type { Session, SessionView, SimplifyTarget } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// "Say that again, simpler" under a text Claude wrote: the button, then "⏳ Simplifying…" while Claude restates this
// target, then the simpler version.
export function SimplerText({
  simpler,
  target,
  session,
  busy,
  send,
}: {
  simpler: string | undefined;
  target: SimplifyTarget;
  session: Session;
  busy: SessionView["busy"];
  send: LiveSession["send"];
}): ReactElement {
  if (simpler !== undefined) {
    return (
      <p className="simpler">
        💬 <MathText text={simpler} glossary={session.glossary} />
      </p>
    );
  }
  if (busy?.command.type === "simplify" && sameTarget(busy.command.target, target)) {
    return <p className="muted">⏳ {busy.message}</p>;
  }
  return (
    <p className="simpler">
      <button
        type="button"
        className="link-button"
        disabled={busy !== null}
        onClick={() => send({ type: "simplify", target })}
      >
        Say that again, simpler
      </button>
    </p>
  );
}

function sameTarget(a: SimplifyTarget, b: SimplifyTarget): boolean {
  switch (a.kind) {
    case "briefing":
      return b.kind === "briefing";
    case "feedback":
      return b.kind === "feedback" && b.questionId === a.questionId;
    case "sideAnswer":
      return b.kind === "sideAnswer" && b.sideQuestionIndex === a.sideQuestionIndex;
  }
}
