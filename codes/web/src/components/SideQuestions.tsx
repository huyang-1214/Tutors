import { useState, type ReactElement } from "react";
import type { GrillProgress, SessionCommand, SessionView } from "../../../shared/schemas";
import { MathText } from "./MathText";
import { SimplerText } from "./SimplerText";
import { SourceLink } from "./SourceViewer";

// "Ask Claude": a question about the Documents, answered beside the Rounds without changing progress. Answers are
// listed newest first; one that would give away an open Question comes back as a Hint, marked as one. Each can be said
// again, simpler; it is named by its place in Grill's list, oldest first.
export function SideQuestions({
  view,
  sideQuestions,
  send,
}: {
  view: SessionView;
  sideQuestions: GrillProgress["sideQuestions"];
  send: (command: SessionCommand) => Promise<SessionView | null>;
}): ReactElement {
  const { session, busy } = view;
  const [question, setQuestion] = useState("");
  const canAsk = busy === null && question.trim() !== "";

  // The question stays in the box until Claude has answered it, so a failure loses nothing.
  async function ask() {
    if (!canAsk) return;
    const next = await send({ type: "sideQuestion", question });
    if (next !== null && next.error === null) setQuestion("");
  }

  return (
    <section className="side-questions">
      <h3>Ask Claude</h3>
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
                target={{ kind: "sideAnswer", sideQuestionIndex: index }}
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
