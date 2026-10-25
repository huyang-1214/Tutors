import { useState, type ReactElement } from "react";
import { countedVerdict, isQuestionClosed, maxHints, wasQuestionMissed } from "../../../shared/grillLimits";
import type { Question, Session, SessionView } from "../../../shared/schemas";
import { navigate, sessionPagePath } from "../router";
import type { LiveSession } from "../useSession";
import { Feedback } from "./Feedback";
import { LevelTag } from "./levels";
import { MathText } from "./MathText";

// One Question of a Round: open with the answer box, running while Claude grades it or explains it after an
// "I don't know", closed with its feedback.
export function QuestionCard({
  question,
  number,
  session,
  busy,
  send,
}: {
  question: Question;
  number: number;
  session: Session;
  busy: SessionView["busy"];
  send: LiveSession["send"];
}): ReactElement {
  const [answer, setAnswer] = useState("");
  const ideas = question.ideaIds.map((ideaId) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId);
  const hintsLeft = maxHints - question.hints.length;
  const closed = isQuestionClosed(question);
  // What Claude is doing for this Question, if anything.
  const busyHere =
    busy !== null && "questionId" in busy.command && busy.command.questionId === question.id ? busy : null;
  // The Answer Claude is grading now, or the Give up it is explaining, shown in place of the answer box.
  const running =
    busyHere?.command.type === "answer"
      ? { answer: busyHere.command.answer, message: busyHere.message }
      : busyHere?.command.type === "giveUp"
        ? { answer: undefined, message: busyHere.message }
        : null;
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
      {closed ? (
        <>
          <AnswerEcho answer={question.answer} session={session} />
          <Feedback question={question} session={session} busy={busy} send={send} />
          <LearnThis question={question} session={session} />
        </>
      ) : running !== null ? (
        <>
          <AnswerEcho answer={running.answer} session={session} />
          <p className="muted">⏳ {running.message}</p>
        </>
      ) : (
        <>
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
              disabled={busy !== null || hintsLeft === 0}
              title={hintsLeft > 0 ? "Each hint is more detailed" : "No hints left: answer, or say you don't know"}
              onClick={() => send({ type: "hint", questionId: question.id })}
            >
              Hint ({hintsLeft} left)
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => send({ type: "giveUp", questionId: question.id })}
            >
              I don't know
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={busy !== null || answer.trim() === ""}
              onClick={() => send({ type: "answer", questionId: question.id, answer })}
            >
              Submit
            </button>
          </div>
          {busyHere?.command.type === "hint" && <p className="muted">⏳ {busyHere.message}</p>}
        </>
      )}
    </article>
  );
}

// "📘 Learn this" under a missed Question: a link per idea not judged correct (every idea when the Answer was right
// only after a Hint) to that idea's Lesson in Learn, named when the Question tests several ideas.
function LearnThis({ question, session }: { question: Question; session: Session }): ReactElement | null {
  if (!wasQuestionMissed(question)) return null;
  const missed = (question.verdicts ?? []).filter(({ verdict }) => countedVerdict(verdict, question) !== "correct");
  const several = question.ideaIds.length > 1;
  return (
    <p className="learn-this">
      {missed.map(({ ideaId }) => {
        const title = session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
        return (
          // No glossary tooltips: a tooltip can't sit inside a button.
          <button
            key={ideaId}
            type="button"
            className="link-button"
            onClick={() => navigate(sessionPagePath(session.id, "learn", ideaId))}
          >
            📘 Learn this
            {several && (
              <>
                : <MathText text={title} />
              </>
            )}
          </button>
        );
      })}
    </p>
  );
}

// The learner's Answer as sent; a Give up shows as "— I don't know —".
function AnswerEcho({ answer, session }: { answer: string | undefined; session: Session }): ReactElement {
  return (
    <p className="question-answer">
      {answer === undefined ? "— I don't know —" : <MathText text={answer} glossary={session.glossary} />}
    </p>
  );
}
