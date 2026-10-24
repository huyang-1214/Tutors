import { useState, type ReactElement } from "react";
import type { Question, Session } from "../../../shared/schemas";
import { LevelTag } from "./levels";
import { MathText } from "./MathText";

const maxHints = 3;

// One Question of a Round. Submit, Hint and I don't know arrive with grading, Hints and Give up.
export function QuestionCard({
  question,
  number,
  session,
}: {
  question: Question;
  number: number;
  session: Session;
}): ReactElement {
  const [answer, setAnswer] = useState("");
  const ideas = question.ideaIds.map((ideaId) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId);
  const hintsLeft = maxHints - question.hints.length;
  return (
    <article className="question-card">
      <p className="question-text">
        <strong>Q{number}</strong> <LevelTag level={question.level} />{" "}
        <MathText text={question.text} glossary={session.glossary} />
      </p>
      <p className="question-ideas muted">
        {ideas.length === 1 ? "Idea:" : "Ideas:"} <MathText text={ideas.join(", ")} glossary={session.glossary} />
      </p>
      {question.hints.map((hint, index) => (
        <p key={index} className="question-hint">
          💡 Hint {index + 1}: <MathText text={hint} glossary={session.glossary} />
        </p>
      ))}
      <textarea
        className="text-input"
        rows={4}
        placeholder="Your answer, in your own words…"
        aria-label={`Your answer to Q${number}`}
        value={answer}
        onChange={(event) => setAnswer(event.target.value)}
      />
      <div className="question-actions">
        <button
          type="button"
          disabled
          title={hintsLeft > 0 ? "Each hint is more detailed" : "No hints left: answer, or say you don't know"}
        >
          Hint ({hintsLeft} left)
        </button>
        <button type="button" disabled>
          I don't know
        </button>
        <button type="button" className="primary-button" disabled>
          Submit
        </button>
      </div>
    </article>
  );
}
