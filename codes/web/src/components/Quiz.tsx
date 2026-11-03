import { useState, type ReactElement } from "react";
import { isQuizAnswerCorrect, isLessonDone } from "../../../shared/lessonProgress";
import type { GlossaryTerm, Lesson, QuizQuestion } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// Which of a Lesson's questions show unanswered again after Redo or Redo quiz, until each one's next Check is saved.
// Their saved answers stay (progress never goes back) but aren't shown or counted. `round` grows with each Redo quiz,
// so every question starts again with nothing picked. Held by whoever shows the Quiz, so a score beside it can count
// only the answers on show.
export type QuizRedo = {
  cleared: ReadonlySet<number>;
  round: number;
  redo: (questionIndex: number) => void;
  redoAll: (questionCount: number) => void;
  checked: (questionIndex: number) => void;
};

export function useQuizRedo(): QuizRedo {
  const [cleared, setCleared] = useState<ReadonlySet<number>>(new Set());
  const [round, setRound] = useState(0);
  return {
    cleared,
    round,
    redo: (questionIndex) => setCleared((now) => new Set([...now, questionIndex])),
    redoAll: (questionCount) => {
      setCleared(new Set(Array.from({ length: questionCount }, (_, index) => index)));
      setRound((now) => now + 1);
    },
    checked: (questionIndex) =>
      setCleared((now) => new Set([...now].filter((index) => index !== questionIndex))),
  };
}

// The answers a Lesson's Quiz shows: each question's saved answer, unless it has been redone and not checked since.
export function shownAnswers(lesson: Lesson, cleared: ReadonlySet<number>): (readonly number[] | undefined)[] {
  return lesson.quiz.map(({ chosenIndexes }, index) => (cleared.has(index) ? undefined : chosenIndexes));
}

// A Lesson's Quiz: each question is checked as soon as the learner presses Check, with no Claude call, and shows the
// correct choices and why. Redo clears a question; the next Check replaces its saved answer. `locked` while Claude
// is busy or Learn isn't going. Key it by the lesson number, so another Lesson starts with nothing picked. "Lesson
// done" shows once every question is answered and none is redone.
export function Quiz({
  lesson,
  glossary,
  locked,
  send,
  redo,
}: {
  lesson: Lesson;
  glossary: readonly GlossaryTerm[];
  locked: boolean;
  send: LiveSession["send"];
  redo: QuizRedo;
}): ReactElement {
  const strings = useStrings().learn.quiz;
  const shown = shownAnswers(lesson, redo.cleared);
  return (
    <section className="lesson-section quiz">
      <h3>{strings.heading}</h3>
      <ol>
        {lesson.quiz.map((question, index) => (
          <QuizItem
            key={`${index}-${redo.round}`}
            lessonNumber={lesson.number}
            questionIndex={index}
            question={question}
            glossary={glossary}
            locked={locked}
            send={send}
            saved={shown[index]}
            onRedo={() => redo.redo(index)}
            onChecked={() => redo.checked(index)}
          />
        ))}
      </ol>
      {isLessonDone(lesson) && shown.every((answer) => answer !== undefined) && <p className="quiz-done">{strings.lessonDone}</p>}
    </section>
  );
}

function QuizItem({
  lessonNumber,
  questionIndex,
  question,
  glossary,
  locked,
  send,
  saved,
  onRedo,
  onChecked,
}: {
  lessonNumber: number;
  questionIndex: number;
  question: QuizQuestion;
  glossary: readonly GlossaryTerm[];
  locked: boolean;
  send: LiveSession["send"];
  saved: readonly number[] | undefined;
  onRedo: () => void;
  onChecked: () => void;
}): ReactElement {
  const strings = useStrings().learn.quiz;
  const [picked, setPicked] = useState<number[]>([]);
  const multiple = question.kind === "multiple";

  const pick = (choiceIndex: number, on: boolean) =>
    setPicked(
      multiple ? (on ? [...picked, choiceIndex] : picked.filter((each) => each !== choiceIndex)) : [choiceIndex],
    );
  const check = async () => {
    const view = await send({ type: "answerQuiz", lessonNumber, questionIndex, chosenIndexes: picked });
    if (view !== null) onChecked();
  };

  return (
    <li className="quiz-question">
      <p>
        <MathText text={question.question} glossary={glossary} />
        {multiple && strings.selectAll}
      </p>
      <ul className="quiz-choices">
        {question.choices.map((choice, choiceIndex) => {
          const chosen = saved === undefined ? picked.includes(choiceIndex) : saved.includes(choiceIndex);
          const marking =
            saved === undefined
              ? ""
              : question.correctIndexes.includes(choiceIndex)
                ? " correct"
                : chosen
                  ? " wrong"
                  : "";
          return (
            <li key={choiceIndex} className={`quiz-choice${marking}`}>
              <label>
                <input
                  type={multiple ? "checkbox" : "radio"}
                  name={`quiz-${lessonNumber}-${questionIndex}`}
                  checked={chosen}
                  disabled={saved !== undefined || locked}
                  onChange={(event) => pick(choiceIndex, event.target.checked)}
                />{" "}
                <MathText text={choice} glossary={glossary} />
              </label>
            </li>
          );
        })}
      </ul>
      {saved === undefined ? (
        <button
          type="button"
          className="primary-button"
          disabled={picked.length === 0 || locked}
          onClick={() => void check()}
        >
          {strings.check}
        </button>
      ) : (
        <div className="quiz-feedback">
          <p>
            <strong>{isQuizAnswerCorrect(question, saved) ? strings.right : strings.notQuite}</strong>
          </p>
          <MathText text={question.explanation} glossary={glossary} isBlock />
          <button
            type="button"
            className="link-button"
            disabled={locked}
            onClick={() => {
              setPicked([]);
              onRedo();
            }}
          >
            {strings.redo}
          </button>
        </div>
      )}
    </li>
  );
}
