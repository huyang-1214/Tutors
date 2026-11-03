import { useMemo, useRef, useState, type ReactElement } from "react";
import { ideaLessonOf, isQuizAnswerCorrect } from "../../../shared/lessonProgress";
import type { LearnProgress, Lesson, Session, Visual } from "../../../shared/schemas";
import { renderVisual } from "../../../shared/visualRenderer";
import { learnFilePath } from "../api";
import { useLanguage, useStrings } from "../language";
import { navigate, sessionPagePath } from "../router";
import type { LiveSession } from "../useSession";
import { Quiz, shownAnswers, useQuizRedo } from "./Quiz";
import { MathText } from "./MathText";
import { SourceLink } from "./SourceViewer";

// A Lesson in the page (not an iframe): the Lessons it builds on, why it matters, its sections with their sources,
// an example, a recap, and its Quiz. `onOpenIdea` opens another idea's Lesson. The Quiz is locked while Claude is
// busy or Learn isn't going.
export function LessonView({
  session,
  learn,
  lesson,
  onOpenIdea,
  busy,
  send,
}: {
  session: Session;
  learn: LearnProgress;
  lesson: Lesson;
  onOpenIdea: (ideaId: string) => void;
  busy: boolean;
  send: LiveSession["send"];
}): ReactElement {
  const { learn: learnText, labels } = useStrings();
  const lessonText = learnText.lesson;
  const quizLocked = busy || learn.stage !== "active";
  const quizRedo = useQuizRedo();
  const quizPlace = useRef<HTMLDivElement>(null);
  const { content } = lesson;
  const { glossary } = session;
  const buildsOn = content.buildsOnIdeaIds.flatMap((ideaId) => {
    const idea = session.ideas.find(({ id }) => id === ideaId);
    return idea !== undefined && ideaLessonOf(learn, ideaId) !== undefined ? [idea] : [];
  });
  const shown = shownAnswers(lesson, quizRedo.cleared);
  const right = lesson.quiz.filter((question, index) => {
    const answer = shown[index];
    return answer !== undefined && isQuizAnswerCorrect(question, answer);
  }).length;
  return (
    <article className="lesson">
      {lesson.quiz.some(({ chosenIndexes }) => chosenIndexes !== undefined) && (
        // "↺ Redo quiz": every question unanswered again at once, then down to the Quiz. The score counts only the
        // answers on show; the saved ones (and so the Lesson being done) stay until each question is checked again.
        <p className="lesson-quiz-bar">
          <span className="muted">{lessonText.quizScore(right, lesson.quiz.length)}</span>
          <button
            type="button"
            className="primary-button"
            disabled={quizLocked}
            onClick={() => {
              quizRedo.redoAll(lesson.quiz.length);
              quizPlace.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          >
            {lessonText.redoQuiz}
          </button>
        </p>
      )}
      {buildsOn.length > 0 && (
        <p className="muted lesson-builds-on">
          {lessonText.buildsOn}
          {buildsOn.map((idea) => (
            // No glossary tooltips: a tooltip can't sit inside a button.
            <button key={idea.id} type="button" className="link-button" onClick={() => onOpenIdea(idea.id)}>
              <MathText text={idea.title} />
            </button>
          ))}
        </p>
      )}
      <h2>
        <MathText text={content.title} glossary={glossary} />
      </h2>
      <MathText text={content.whyItMatters} glossary={glossary} isBlock />
      {content.sections.map((section, index) => (
        <section key={index} className="lesson-section">
          <h3>
            <MathText text={section.heading} glossary={glossary} />
            {section.addedFromQuestion === true && <span className="added-pill">{lessonText.addedPill}</span>}
          </h3>
          {section.ideaIds !== undefined && (
            <p className="muted lesson-connects">
              {lessonText.connects}
              <MathText
                text={section.ideaIds
                  .map((ideaId) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId)
                  .join(labels.ideaSeparator)}
              />
            </p>
          )}
          <MathText text={section.text} glossary={glossary} isBlock />
          <div className="lesson-sources">
            {section.sources.map((source, sourceIndex) => (
              <SourceLink key={sourceIndex} session={session} location={source} />
            ))}
          </div>
          {section.visual !== undefined && <LessonVisual session={session} visual={section.visual} />}
        </section>
      ))}
      <section className="lesson-section">
        <h3>{lessonText.example}</h3>
        <MathText text={content.example.text} glossary={glossary} isBlock />
        {content.example.source !== undefined && (
          <div className="lesson-sources">
            <SourceLink session={session} location={content.example.source} />
          </div>
        )}
        {content.example.visual !== undefined && <LessonVisual session={session} visual={content.example.visual} />}
      </section>
      <section className="lesson-section">
        <h3>{lessonText.recap}</h3>
        <ul>
          {content.recap.map((line, index) => (
            <li key={index}>
              <MathText text={line} glossary={glossary} />
            </li>
          ))}
        </ul>
      </section>
      <div ref={quizPlace}>
        <Quiz
          key={lesson.number}
          lesson={lesson}
          glossary={glossary}
          locked={quizLocked}
          send={send}
          redo={quizRedo}
        />
      </div>
      <footer className="lesson-footer muted">
        {lessonText.askOnTheRight} ·{" "}
        <a href={learnFilePath(session.id, `lessons/${lesson.fileName}`)} target="_blank" rel="noreferrer">
          {lessonText.openAsPage}
        </a>{" "}
        ·{" "}
        <button type="button" className="link-button" onClick={() => navigate(sessionPagePath(session.id, "grill"))}>
          {lessonText.grillMeOnThis}
        </button>
        {learn.stage === "active" && <Regenerate lesson={lesson} busy={busy} send={send} />}
      </footer>
    </article>
  );
}

// A section's or the Example's Visual, after its text and sources: drawn by the shared renderer, as on the saved pages,
// in the current Language, with its own sources under it.
function LessonVisual({ session, visual }: { session: Session; visual: Visual }): ReactElement {
  const [language] = useLanguage();
  const { glossary } = session;
  const html = useMemo(() => renderVisual(visual, glossary, language), [visual, glossary, language]);
  return (
    <>
      <div className="lesson-visual" dangerouslySetInnerHTML={{ __html: html }} />
      <div className="lesson-sources">
        {visual.sources.map((source, sourceIndex) => (
          <SourceLink key={sourceIndex} session={session} location={source} />
        ))}
      </div>
    </>
  );
}

// "↻ Regenerate lesson", while Learn is going, with an inline confirm: the Lesson is written again in a fresh
// conversation, and its Quiz answers reset.
function Regenerate({
  lesson,
  busy,
  send,
}: {
  lesson: Lesson;
  busy: boolean;
  send: LiveSession["send"];
}): ReactElement {
  const { learn: learnText, shell } = useStrings();
  const lessonText = learnText.lesson;
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <>
        {" · "}
        <button
          type="button"
          className="link-button"
          title={lessonText.regenerateTitle}
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          {lessonText.regenerate}
        </button>
      </>
    );
  }
  return (
    <span className="lesson-regenerate-confirm">
      {" · "}
      {lessonText.regenerateConfirm}{" "}
      <button
        type="button"
        className="danger-button"
        disabled={busy}
        onClick={() => {
          setConfirming(false);
          void send({ type: "regenerateLesson", lessonNumber: lesson.number });
        }}
      >
        {lessonText.regenerateConfirmButton}
      </button>{" "}
      <button type="button" className="link-button" onClick={() => setConfirming(false)}>
        {shell.cancel}
      </button>
    </span>
  );
}
