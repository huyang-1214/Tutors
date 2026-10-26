import { useState, type ReactElement } from "react";
import { countedVerdict, isQuestionClosed, maxHints, wasQuestionMissed } from "../../../shared/grillLimits";
import type { Question, Session, SessionView } from "../../../shared/schemas";
import { navigate, sessionPagePath } from "../router";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { Feedback } from "./Feedback";
import { LevelTag } from "./levels";
import { MathText } from "./MathText";

// One Question of a Round: open with the answer box, or a choice Question's options, running while Claude grades it
// or explains it after an "I don't know", closed with its feedback. A choice Answer is checked at once, never running.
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
  const { grill: grillText, labels } = useStrings();
  const [answer, setAnswer] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  // Only a choice Question has options.
  const { choices } = question;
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
        <strong>{grillText.questionNumber(number)}</strong> <LevelTag level={question.level} />{" "}
        <MathText text={question.text} glossary={session.glossary} />
      </p>
      <p className="question-ideas muted">
        {grillText.ideasLabel(ideas.length)}
        <MathText text={ideas.join(labels.ideaSeparator)} glossary={session.glossary} />
      </p>
      {question.hints.map((hint, index) => (
        <p key={index} className="question-hint">
          {grillText.hintLabel(index + 1)}
          <MathText text={hint} glossary={session.glossary} />
        </p>
      ))}
      {closed ? (
        <>
          {/* A choice Answer shows as the options picked. */}
          {question.picked === undefined && <AnswerEcho answer={question.answer} session={session} />}
          {choices !== undefined && (
            <ChoiceOptions
              question={question}
              choices={choices}
              picked={question.picked ?? []}
              locked
              session={session}
              onPick={() => undefined}
            />
          )}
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
          {choices === undefined ? (
            <textarea
              className="text-input"
              rows={4}
              placeholder={grillText.answerPlaceholder}
              aria-label={grillText.answerLabel(number)}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
          ) : (
            <ChoiceOptions
              question={question}
              choices={choices}
              picked={picked}
              locked={busy !== null}
              session={session}
              onPick={setPicked}
            />
          )}
          <div className="question-actions">
            <button
              type="button"
              disabled={busy !== null || hintsLeft === 0}
              title={hintsLeft > 0 ? grillText.hintTitle : grillText.noHintsTitle}
              onClick={() => send({ type: "hint", questionId: question.id })}
            >
              {grillText.hintButton(hintsLeft)}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => send({ type: "giveUp", questionId: question.id })}
            >
              {grillText.giveUpButton}
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={busy !== null || (choices === undefined ? answer.trim() === "" : picked.length === 0)}
              onClick={() =>
                send(
                  choices === undefined
                    ? { type: "answer", questionId: question.id, answer }
                    : { type: "answer", questionId: question.id, picked: [...picked].sort((a, b) => a - b) },
                )
              }
            >
              {grillText.submitButton}
            </button>
          </div>
          {busyHere?.command.type === "hint" && <p className="muted">⏳ {busyHere.message}</p>}
        </>
      )}
    </article>
  );
}

// A choice Question's options in a group named by its format: radios for Single choice, checkboxes for Multiple
// choice. Once closed they are locked, each pick marked ✓ or ✗ and the right options tagged, coloured as Learn's Quiz
// marks its choices. An open one's right options aren't in the view, so nothing is marked before then.
function ChoiceOptions({
  question,
  choices,
  picked,
  locked,
  session,
  onPick,
}: {
  question: Question;
  choices: string[];
  picked: number[];
  locked: boolean;
  session: Session;
  onPick: (picked: number[]) => void;
}): ReactElement {
  const { grill: grillText, labels } = useStrings();
  const multiple = question.format === "multiple";
  const right = question.correctIndexes ?? [];
  const pick = (index: number, on: boolean) =>
    onPick(multiple ? (on ? [...picked, index] : picked.filter((each) => each !== index)) : [index]);
  return (
    <fieldset className="question-choices">
      <legend>
        {labels.questionFormatNames[multiple ? "multiple" : "single"]}
        {multiple && grillText.pickAllThatApply}
      </legend>
      <ul className="quiz-choices">
        {choices.map((choice, index) => {
          const isPicked = picked.includes(index);
          const isRight = right.includes(index);
          const marked = right.length > 0 && isPicked;
          const marking = isRight ? " correct" : marked ? " wrong" : "";
          return (
            <li key={index} className={`quiz-choice${marking}`}>
              <label>
                <input
                  type={multiple ? "checkbox" : "radio"}
                  name={`${question.id}-options`}
                  checked={isPicked}
                  disabled={locked}
                  onChange={(event) => pick(index, event.target.checked)}
                />{" "}
                <MathText text={choice} glossary={session.glossary} />
              </label>
              {marked && (
                <>
                  {" "}
                  <span role="img" aria-label={isRight ? grillText.rightPick : grillText.wrongPick}>
                    {isRight ? "✓" : "✗"}
                  </span>
                </>
              )}
              {isRight && (
                <>
                  {" "}
                  <span className="tag">{grillText.rightOption}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

// "📘 Learn this" under a missed Question: a link per idea not judged correct (every idea when the Answer was right
// only after a Hint) to that idea's Lesson in Learn, named when the Question tests several ideas.
function LearnThis({ question, session }: { question: Question; session: Session }): ReactElement | null {
  const grillText = useStrings().grill;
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
            {several ? (
              <>
                {grillText.learnThisIdea}
                <MathText text={title} />
              </>
            ) : (
              grillText.learnThis
            )}
          </button>
        );
      })}
    </p>
  );
}

// The learner's Answer as sent; a Give up shows as "— I don't know —".
function AnswerEcho({ answer, session }: { answer: string | undefined; session: Session }): ReactElement {
  const grillText = useStrings().grill;
  return (
    <p className="question-answer">
      {answer === undefined ? grillText.gaveUpAnswer : <MathText text={answer} glossary={session.glossary} />}
    </p>
  );
}
