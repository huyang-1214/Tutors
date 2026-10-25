import { useState, type ReactElement } from "react";
import { ideaLessonOf } from "../../../shared/lessonProgress";
import type { LearnProgress, Lesson, Session } from "../../../shared/schemas";
import { learnFilePath } from "../api";
import { useStrings } from "../language";
import { navigate, sessionPagePath } from "../router";
import type { LiveSession } from "../useSession";
import { Quiz } from "./Quiz";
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
  const strings = useStrings().learn.lesson;
  const quizLocked = busy || learn.stage !== "active";
  const { content } = lesson;
  const { glossary } = session;
  const buildsOn = content.buildsOnIdeaIds.flatMap((ideaId) => {
    const idea = session.ideas.find(({ id }) => id === ideaId);
    return idea !== undefined && ideaLessonOf(learn, ideaId) !== undefined ? [idea] : [];
  });
  return (
    <article className="lesson">
      {buildsOn.length > 0 && (
        <p className="muted lesson-builds-on">
          {strings.buildsOn}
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
            {section.addedFromQuestion === true && <span className="added-pill">{strings.addedPill}</span>}
          </h3>
          {section.ideaIds !== undefined && (
            <p className="muted lesson-connects">
              {strings.connects}
              <MathText
                text={section.ideaIds
                  .map((ideaId) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId)
                  .join(", ")}
              />
            </p>
          )}
          <MathText text={section.text} glossary={glossary} isBlock />
          <div className="lesson-sources">
            {section.sources.map((source, sourceIndex) => (
              <SourceLink key={sourceIndex} session={session} location={source} />
            ))}
          </div>
        </section>
      ))}
      <section className="lesson-section">
        <h3>{strings.example}</h3>
        <MathText text={content.example.text} glossary={glossary} isBlock />
        {content.example.source !== undefined && (
          <div className="lesson-sources">
            <SourceLink session={session} location={content.example.source} />
          </div>
        )}
      </section>
      <section className="lesson-section">
        <h3>{strings.recap}</h3>
        <ul>
          {content.recap.map((line, index) => (
            <li key={index}>
              <MathText text={line} glossary={glossary} />
            </li>
          ))}
        </ul>
      </section>
      <Quiz key={lesson.number} lesson={lesson} glossary={glossary} locked={quizLocked} send={send} />
      <footer className="lesson-footer muted">
        {strings.askOnTheRight} ·{" "}
        <a href={learnFilePath(session.id, `lessons/${lesson.fileName}`)} target="_blank" rel="noreferrer">
          {strings.openAsPage}
        </a>{" "}
        ·{" "}
        <button type="button" className="link-button" onClick={() => navigate(sessionPagePath(session.id, "grill"))}>
          {strings.grillMeOnThis}
        </button>
        {learn.stage === "active" && <Regenerate lesson={lesson} busy={busy} send={send} />}
      </footer>
    </article>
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
  const strings = useStrings().learn.lesson;
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <>
        {" · "}
        <button
          type="button"
          className="link-button"
          title={strings.regenerateTitle}
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          {strings.regenerate}
        </button>
      </>
    );
  }
  return (
    <span className="lesson-regenerate-confirm">
      {" · "}
      {strings.regenerateConfirm}{" "}
      <button
        type="button"
        className="danger-button"
        disabled={busy}
        onClick={() => {
          setConfirming(false);
          void send({ type: "regenerateLesson", lessonNumber: lesson.number });
        }}
      >
        {strings.regenerateConfirmButton}
      </button>{" "}
      <button type="button" className="link-button" onClick={() => setConfirming(false)}>
        {strings.cancel}
      </button>
    </span>
  );
}
