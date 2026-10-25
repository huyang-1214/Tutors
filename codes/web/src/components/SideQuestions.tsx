import { useState, type ReactElement } from "react";
import type { GrillProgress, SessionView } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";
import { SimplerText } from "./SimplerText";
import { SourceLink } from "./SourceViewer";

// "Ask Claude": a question about the Documents, answered beside the Rounds without changing progress. Answers are
// listed newest first; one that would give away an open Question comes back as a Hint, marked as one. Each can be said
// again, simpler; it is named by its place in Grill's list, oldest first. "🧹 Clear" empties the panel after an inline
// confirm; "🗜 Compact" shrinks Grill's Claude conversation.
export function SideQuestions({
  view,
  sideQuestions,
  send,
}: {
  view: SessionView;
  sideQuestions: GrillProgress["sideQuestions"];
  send: LiveSession["send"];
}): ReactElement {
  const { session, busy } = view;
  const [question, setQuestion] = useState("");
  const [confirmingClear, setConfirmingClear] = useState(false);
  const canAsk = busy === null && question.trim() !== "";
  const canClear = busy === null && sideQuestions.length > 0;
  const canCompact = busy === null && view.grill?.sdkSessionId !== undefined;

  // The question stays in the box until Claude has answered it, so a failure loses nothing.
  async function ask() {
    if (!canAsk) return;
    const next = await send({ type: "sideQuestion", question });
    if (next !== null && next.error === null) setQuestion("");
  }

  async function clear() {
    setConfirmingClear(false);
    await send({ type: "clearSideQuestions" });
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
          onClick={() => void send({ type: "compact" })}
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
      {busy?.command.type === "compact" && <p className="muted side-compacting">⏳ Compacting Claude's memory…</p>}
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
        {busy?.command.type === "sideQuestion" && <span className="muted">⏳ {busy.message}</span>}
        <button type="button" className="primary-button" disabled={!canAsk} onClick={() => void ask()}>
          Ask
        </button>
      </div>
      <ul className="side-answers">
        {sideQuestions
          .map((asked, index) => ({ ...asked, index }))
          .reverse()
          .map(({ question: asked, answer, location, isHint, simpler, index }) => (
            <li key={index}>
              <p className="side-question">
                🙋 <MathText text={asked} glossary={session.glossary} />
              </p>
              <div>
                {isHint === true && "(A hint, since it's about an open question) "}
                <MathText text={answer} glossary={session.glossary} />
                {location !== undefined && (
                  <>
                    {" "}
                    <SourceLink session={session} location={location} />
                  </>
                )}
              </div>
              <SimplerText
                simpler={simpler}
                command={{ type: "simplify", target: { kind: "sideAnswer", sideQuestionIndex: index } }}
                session={session}
                busy={busy}
                send={send}
              />
            </li>
          ))}
      </ul>
    </section>
  );
}
