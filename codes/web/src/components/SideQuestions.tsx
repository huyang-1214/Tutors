import { useState, type ReactElement, type ReactNode } from "react";
import type { Mode, SessionCommand, SessionView, SideQuestion } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";
import { SimplerText, type SimplifyCommand } from "./SimplerText";
import { SourceLink } from "./SourceViewer";

// Each Mode's commands for its own panel: Grill's answer around open Questions, Learn's answer in full and know the
// Lesson open when asked.
const commandsOf = {
  grill: {
    ask: (question: string): SessionCommand => ({ type: "sideQuestion", question }),
    clear: { type: "clearSideQuestions" },
    compact: { type: "compact" },
    simplify: (sideQuestionIndex: number): SimplifyCommand => ({
      type: "simplify",
      target: { kind: "sideAnswer", sideQuestionIndex },
    }),
  },
  learn: {
    ask: (question: string, lessonNumber?: number): SessionCommand =>
      lessonNumber === undefined
        ? { type: "learnSideQuestion", question }
        : { type: "learnSideQuestion", question, lessonNumber },
    clear: { type: "learnClearSideQuestions" },
    compact: { type: "learnCompact" },
    simplify: (sideQuestionIndex: number): SimplifyCommand => ({
      type: "learnSimplify",
      target: { kind: "sideAnswer", sideQuestionIndex },
    }),
  },
} as const satisfies Record<Mode, unknown>;

// "Ask Claude" in either Mode: a question about the Documents, answered without changing progress. Answers are listed
// newest first; in Grill, one that would give away an open Question comes back as a Hint, marked as one. Each can be
// said again, simpler; it is named by its place in the Mode's list, oldest first. "🧹 Clear" empties the panel after
// an inline confirm; "🗜 Compact" shrinks the Mode's Claude conversation (`sdkSessionId`). In Learn, `lessonNumber`
// is the Lesson open, and `actions` adds buttons under each answer.
export function SideQuestions({
  mode,
  view,
  sideQuestions,
  sdkSessionId,
  send,
  lessonNumber,
  actions,
}: {
  mode: Mode;
  view: SessionView;
  sideQuestions: readonly SideQuestion[];
  sdkSessionId: string | undefined;
  send: LiveSession["send"];
  lessonNumber?: number;
  actions?: (sideQuestionIndex: number, asked: SideQuestion) => ReactNode;
}): ReactElement {
  const { session, busy } = view;
  const commands = commandsOf[mode];
  const [question, setQuestion] = useState("");
  const [confirmingClear, setConfirmingClear] = useState(false);
  const canAsk = busy === null && question.trim() !== "";
  const canClear = busy === null && sideQuestions.length > 0;
  const canCompact = busy === null && sdkSessionId !== undefined;

  // The question stays in the box until Claude has answered it, so a failure loses nothing.
  async function ask() {
    if (!canAsk) return;
    const next = await send(commands.ask(question, lessonNumber));
    if (next !== null && next.error === null) setQuestion("");
  }

  async function clear() {
    setConfirmingClear(false);
    await send(commands.clear);
  }

  const count = sideQuestions.length;
  return (
    <section className="side-questions">
      <div className="side-questions-header">
        <h3>Ask Claude</h3>
        <button
          type="button"
          className="link-button"
          title="Remove every answer from this panel. Claude's memory of them stays; Compact shrinks that."
          disabled={!canClear}
          onClick={() => setConfirmingClear(true)}
        >
          🧹 Clear
        </button>
        <button
          type="button"
          className="link-button"
          disabled={!canCompact}
          onClick={() => void send(commands.compact)}
        >
          🗜 Compact
        </button>
      </div>
      {confirmingClear && (
        <div className="question-actions side-clear-confirm">
          <span>{count === 1 ? "Clear 1 answer?" : `Clear ${count} answers?`}</span>
          <button type="button" className="link-button" onClick={() => setConfirmingClear(false)}>
            Cancel
          </button>
          <button type="button" className="primary-button" disabled={!canClear} onClick={() => void clear()}>
            Clear
          </button>
        </div>
      )}
      {busy?.command.type === commands.compact.type && (
        <p className="muted side-compacting">⏳ Compacting Claude's memory…</p>
      )}
      <textarea
        className="text-input"
        rows={4}
        placeholder="Ask Claude about the documents (doesn't change your progress). Enter sends, Shift+Enter adds a line…"
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void ask();
        }}
      />
      <div className="question-actions">
        {busy?.command.type === commands.ask("").type && <span className="muted">⏳ {busy.message}</span>}
        <button type="button" className="primary-button" disabled={!canAsk} onClick={() => void ask()}>
          Ask
        </button>
      </div>
      <ul className="side-answers">
        {sideQuestions
          .map((asked, index) => ({ asked, index }))
          .reverse()
          .map(({ asked, index }) => (
            <li key={index}>
              <p className="side-question">
                🙋 <MathText text={asked.question} glossary={session.glossary} />
              </p>
              <div>
                {asked.isHint === true && "(A hint, since it's about an open question) "}
                <MathText text={asked.answer} glossary={session.glossary} />
                {asked.location !== undefined && (
                  <>
                    {" "}
                    <SourceLink session={session} location={asked.location} />
                  </>
                )}
              </div>
              <SimplerText
                simpler={asked.simpler}
                command={commands.simplify(index)}
                session={session}
                busy={busy}
                send={send}
              />
              {actions?.(index, asked)}
            </li>
          ))}
      </ul>
    </section>
  );
}
