import { useEffect, useRef, useState, type ReactElement } from "react";
import { ideaStandingOf } from "../../../shared/grillLimits";
import { ideaLessonOf, isLessonDone, pickNextIdea, writtenReferenceSheets } from "../../../shared/lessonProgress";
import { statusIcons } from "../../../shared/levels";
import type { KeyIdea, LearnProgress, SessionCommand, SessionView } from "../../../shared/schemas";
import { learnFilePath } from "../api";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlossaryList } from "../components/GlossaryList";
import { LessonView } from "../components/LessonView";
import { MathText } from "../components/MathText";
import { SessionTopBar } from "../components/SessionTopBar";
import { SideQuestions } from "../components/SideQuestions";
import type { LiveSession } from "../useSession";

// The commands that have Claude write a Lesson, which the centre waits on.
const writingCommands: readonly SessionCommand["type"][] = ["learnAcceptBriefing", "openLesson"];

// Learn past its Briefing: the Key ideas on the left (a Lesson is written when one without opens, and "Next lesson →"
// picks one by Grill's Statuses), the selected idea's Lesson in the centre, Ask Claude and the glossary on the right.
// `ideaId` (`?idea=`) is the idea to show first.
export function LearnScreen({
  view,
  learn,
  send,
  ideaId,
}: {
  view: SessionView;
  learn: LearnProgress;
  send: LiveSession["send"];
  ideaId?: string;
}): ReactElement {
  const { session } = view;
  const busy = view.busy !== null;
  const active = learn.stage === "active";
  const newestIdea = learn.lessons.findLast(({ kind }) => kind === "idea")?.ideaIds[0];

  const [selected, setSelected] = useState<string | null>(ideaId ?? newestIdea ?? null);
  // A newly written Lesson is selected at once.
  const [lessonCount, setLessonCount] = useState(learn.lessons.length);
  if (learn.lessons.length !== lessonCount) {
    setLessonCount(learn.lessons.length);
    if (learn.lessons.length > lessonCount && newestIdea !== undefined) setSelected(newestIdea);
  }

  const open = (idea: KeyIdea) => {
    setSelected(idea.id);
    if (ideaLessonOf(learn, idea.id) === undefined && active && !busy)
      void send({ type: "openLesson", ideaId: idea.id });
  };

  // Arriving for an idea with no Lesson ("📘 Learn this" from Grill) has it written, once, when Claude is free.
  const ideaOpened = useRef(false);
  useEffect(() => {
    if (ideaOpened.current || ideaId === undefined || !active || busy) return;
    ideaOpened.current = true;
    if (ideaLessonOf(learn, ideaId) === undefined && session.ideas.some(({ id }) => id === ideaId)) {
      void send({ type: "openLesson", ideaId });
    }
  }, [ideaId, active, busy, learn, session.ideas, send]);

  const next = active ? pickNextIdea(session.ideas, learn, view.grill) : undefined;

  const writing = view.busy !== null && writingCommands.includes(view.busy.command.type) ? view.busy : null;
  const selectedIdea = session.ideas.find(({ id }) => id === selected);
  const lesson = selected === null ? undefined : ideaLessonOf(learn, selected);
  const doneCount = session.ideas.filter((idea) => {
    const written = ideaLessonOf(learn, idea.id);
    return written !== undefined && isLessonDone(written);
  }).length;

  return (
    <>
      <SessionTopBar
        mode="learn"
        session={session}
        busy={view.busy}
        subtitle={lesson?.content.title ?? "Learn"}
        send={send}
      />
      <div className="learn-screen">
        <aside className="learn-ideas">
          <h3>
            Key ideas {doneCount}/{session.ideas.length} done
          </h3>
          <ul className="idea-progress">
            {session.ideas.map((idea) => {
              const written = ideaLessonOf(learn, idea.id);
              const state =
                written === undefined ? "No lesson yet" : isLessonDone(written) ? "Lesson done" : "Lesson ready";
              const icon = written === undefined ? "○" : isLessonDone(written) ? "✓" : "📄";
              return (
                <li key={idea.id}>
                  <button
                    type="button"
                    className={idea.id === selected ? "learn-idea selected" : "learn-idea"}
                    title={`${state}. ${idea.description}`}
                    disabled={busy && written === undefined}
                    onClick={() => open(idea)}
                  >
                    {/* No glossary tooltips: a tooltip can't sit inside a button. */}
                    <span aria-label={state}>{icon}</span> <MathText text={idea.title} />
                    {view.grill !== null && (
                      <span className="learn-idea-status">
                        {statusIcons[ideaStandingOf(view.grill, idea.id).status]}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {next !== undefined && (
            <button
              type="button"
              className="primary-button"
              disabled={busy && ideaLessonOf(learn, next.id) === undefined}
              onClick={() => open(next)}
            >
              Next lesson →
            </button>
          )}
          <p className="learn-sheets">
            {writtenReferenceSheets(learn).map(({ path, from }) => (
              <a key={path} href={learnFilePath(session.id, path)} target="_blank" rel="noreferrer">
                {from === "idea" ? "📄 Reference sheet" : "🧩 How it all fits together"}
              </a>
            ))}
          </p>
        </aside>
        <section className="learn-centre">
          <ErrorBanner mode="learn" view={view} send={send} />
          {writing !== null ? (
            <p className="muted">⏳ {writing.message} (usually 30–70 seconds)</p>
          ) : lesson !== undefined ? (
            <LessonView
              key={lesson.number}
              session={session}
              learn={learn}
              lesson={lesson}
              onOpenIdea={setSelected}
              quizLocked={busy || !active}
              send={send}
            />
          ) : selectedIdea !== undefined ? (
            <p className="muted">
              No lesson on “<MathText text={selectedIdea.title} glossary={session.glossary} />” yet: click it in the
              list to have it written.
            </p>
          ) : (
            <p className="muted">Pick a key idea to learn, or let the app pick with Next lesson.</p>
          )}
        </section>
        <aside className="learn-side">
          <div className="learn-ask">
            <SideQuestions
              mode="learn"
              view={view}
              sideQuestions={learn.sideQuestions}
              sdkSessionId={learn.sdkSessionId}
              send={send}
              lessonNumber={lesson?.number}
            />
          </div>
          <div className="learn-glossary">
            <h3>Glossary</h3>
            <GlossaryList glossary={session.glossary} editable={{ busy, send }} />
          </div>
        </aside>
      </div>
    </>
  );
}
