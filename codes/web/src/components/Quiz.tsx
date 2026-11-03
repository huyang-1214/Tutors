import { useState, type ReactElement } from "react";
import { isQuizAnswerCorrect, isLessonDone } from "../../../shared/lessonProgress";
import type { GlossaryTerm, Lesson, QuizQuestion } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// A Lesson's Quiz: each question is checked as soon as the learner presses Check, with no Claude call, and shows the
// correct choices and why. Redo clears a question; the next Check replaces its saved answer. `locked` while Claude
// is busy or Learn isn't going. Key it by the lesson number, so another Lesson starts with nothing picked. Each new
// `redoRound` (Redo quiz) clears every question at once, as if each one's Redo were pressed.
export function Quiz({
  lesson,
  glossary,
  locked,
  send,
  redoRound = 0,
}: {
  lesson: Lesson;
  glossary: readonly GlossaryTerm[];
  locked: boolean;
  send: LiveSession["send"];
  redoRound?: number;
}): ReactElement {
  const strings = useStrings().learn.quiz;
  return (
    <section className="lesson-section quiz">
      <h3>{strings.heading}</h3>
      <ol>
        {lesson.quiz.map((question, index) => (
          <QuizItem
            key={`${index}-${redoRound}`}
            lessonNumber={lesson.number}
            questionIndex={index}
            question={question}
            glossary={glossary}
            locked={locked}
            send={send}
            redone={redoRound > 0}
          />
        ))}
      </ol>
      {isLessonDone(lesson) && <p className="quiz-done">{strings.lessonDone}</p>}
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
  redone,
}: {
  lessonNumber: number;
  questionIndex: number;
  question: QuizQuestion;
  glossary: readonly GlossaryTerm[];
  locked: boolean;
  send: LiveSession["send"];
  redone: boolean;
}): ReactElement {
  const strings = useStrings().learn.quiz;
  const [picked, setPicked] = useState<number[]>([]);
  // Redo shows the question unanswered again, until its next Check is saved.
  const [redoing, setRedoing] = useState(redone);
  const saved = redoing ? undefined : question.chosenIndexes;
  const multiple = question.kind === "multiple";

  const pick = (choiceIndex: number, on: boolean) =>
    setPicked(
      multiple ? (on ? [...picked, choiceIndex] : picked.filter((each) => each !== choiceIndex)) : [choiceIndex],
    );
  const check = async () => {
    const view = await send({ type: "answerQuiz", lessonNumber, questionIndex, chosenIndexes: picked });
    if (view !== null) setRedoing(false);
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
              setRedoing(true);
            }}
          >
            {strings.redo}
          </button>
        </div>
      )}
    </li>
  );
}
