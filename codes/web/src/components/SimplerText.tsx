import type { ReactElement } from "react";
import type { Session, SessionCommand, SessionView, SimplifyTarget } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// The command that restates a text in its Mode: Grill's simplify or Learn's learnSimplify.
export type SimplifyCommand = Extract<SessionCommand, { type: "simplify" | "learnSimplify" }>;

// "Say that again, simpler" under a text Claude wrote: the button, then "⏳ Simplifying…" while Claude restates this
// target, then the simpler version.
export function SimplerText({
  simpler,
  command,
  session,
  busy,
  send,
}: {
  simpler: string | undefined;
  command: SimplifyCommand;
  session: Session;
  busy: SessionView["busy"];
  send: LiveSession["send"];
}): ReactElement {
  const strings = useStrings().shell;
  if (simpler !== undefined) {
    return (
      <p className="simpler">
        💬 <MathText text={simpler} glossary={session.glossary} />
      </p>
    );
  }
  const working = busy?.command;
  const restating =
    (working?.type === "simplify" || working?.type === "learnSimplify") &&
    working.type === command.type &&
    sameTarget(working.target, command.target);
  if (restating) return <p className="muted">⏳ {busy?.message}</p>;
  return (
    <p className="simpler">
      <button type="button" className="link-button" disabled={busy !== null} onClick={() => send(command)}>
        {strings.sayItSimpler}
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
