import { useState, type ReactElement } from "react";
import { isQuizAnswerCorrect, isLessonDone } from "../../../shared/lessonProgress";
import type { GlossaryTerm, Lesson, QuizQuestion } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// A Lesson's Quiz: each question is checked as soon as the learner presses Check, with no Claude call, and shows the
// correct choices and why. Redo clears a question; the next Check replaces its saved answer. `locked` while Claude
// is busy or Learn isn't going. Key it by the lesson number, so another Lesson starts with nothing picked.
export function Quiz({
  lesson,
  glossary,
  locked,
  send,
}: {
  lesson: Lesson;
  glossary: readonly GlossaryTerm[];
  locked: boolean;
  send: LiveSession["send"];
}): ReactElement {
  return (
    <section className="lesson-section quiz">
      <h3>Quiz</h3>
      <ol>
        {lesson.quiz.map((question, index) => (
          <QuizItem
            key={index}
            lessonNumber={lesson.number}
            questionIndex={index}
            question={question}
            glossary={glossary}
            locked={locked}
            send={send}
          />
        ))}
      </ol>
      {isLessonDone(lesson) && (
        <p className="quiz-done">✓ Lesson done. Your answers are kept as practice; Grill statuses don&apos;t change.</p>
      )}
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
}: {
  lessonNumber: number;
  questionIndex: number;
  question: QuizQuestion;
  glossary: readonly GlossaryTerm[];
  locked: boolean;
  send: LiveSession["send"];
}): ReactElement {
  const [picked, setPicked] = useState<number[]>([]);
  // Redo shows the question unanswered again, until its next Check is saved.
  const [redoing, setRedoing] = useState(false);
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
        {multiple && " (select all that apply)"}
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
          Check
        </button>
      ) : (
        <div className="quiz-feedback">
          <p>
            <strong>{isQuizAnswerCorrect(question, saved) ? "✓ Right" : "✗ Not quite"}</strong>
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
            Redo
          </button>
        </div>
      )}
    </li>
  );
}
