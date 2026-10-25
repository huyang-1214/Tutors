import type { ReactElement } from "react";
import { ideaLessonOf } from "../../../shared/lessonProgress";
import type { LearnProgress, Lesson, Session } from "../../../shared/schemas";
import { learnFilePath } from "../api";
import { MathText } from "./MathText";
import { SourceLink } from "./SourceViewer";

// A Lesson in the page (not an iframe): the Lessons it builds on, why it matters, its sections with their sources,
// an example, a recap, and its Quiz. `onOpenIdea` opens another idea's Lesson.
export function LessonView({
  session,
  learn,
  lesson,
  onOpenIdea,
}: {
  session: Session;
  learn: LearnProgress;
  lesson: Lesson;
  onOpenIdea: (ideaId: string) => void;
}): ReactElement {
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
          Builds on:{" "}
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
          </h3>
          <MathText text={section.text} glossary={glossary} isBlock />
          <div className="lesson-sources">
            {section.sources.map((source, sourceIndex) => (
              <SourceLink key={sourceIndex} session={session} location={source} />
            ))}
          </div>
        </section>
      ))}
      <section className="lesson-section">
        <h3>Example</h3>
        <MathText text={content.example.text} glossary={glossary} isBlock />
        {content.example.source !== undefined && (
          <div className="lesson-sources">
            <SourceLink session={session} location={content.example.source} />
          </div>
        )}
      </section>
      <section className="lesson-section">
        <h3>Recap</h3>
        <ul>
          {content.recap.map((line, index) => (
            <li key={index}>
              <MathText text={line} glossary={glossary} />
            </li>
          ))}
        </ul>
      </section>
      <section className="lesson-section">
        <h3>Quiz</h3>
        <ol className="quiz">
          {lesson.quiz.map((question, index) => (
            <li key={index}>
              <MathText text={question.question} glossary={glossary} />
              {question.kind === "multiple" && " (select all that apply)"}
              <ul>
                {question.choices.map((choice, choiceIndex) => (
                  <li key={choiceIndex}>
                    <MathText text={choice} glossary={glossary} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
      <footer className="lesson-footer muted">
        Anything unclear? Ask Claude on the right. ·{" "}
        <a href={learnFilePath(session.id, `lessons/${lesson.fileName}`)} target="_blank" rel="noreferrer">
          Open as a page
        </a>
      </footer>
    </article>
  );
}
