import { useEffect, useRef, useState, type ReactElement } from "react";
import { ideaStandingOf } from "../../../shared/grillLimits";
import {
  ideaLessonOf,
  isLessonDone,
  isReviewUnlocked,
  nextReviewGroup,
  pickNextIdea,
  reviewLessonsOf,
  writtenReferenceSheets,
} from "../../../shared/lessonProgress";
import { statusIcons } from "../../../shared/levels";
import type { KeyIdea, LearnProgress, Lesson, SessionCommand, SessionView } from "../../../shared/schemas";
import { learnFilePath } from "../api";
import { useStrings } from "../language";
import { ErrorBanner } from "../components/ErrorBanner";
import { GlossaryList } from "../components/GlossaryList";
import { LessonView } from "../components/LessonView";
import { MathText } from "../components/MathText";
import { NotesForClaude, type NoteDraft } from "../components/NotesForClaude";
import { SessionTopBar } from "../components/SessionTopBar";
import { SideQuestions } from "../components/SideQuestions";
import { StartOverButton } from "../components/StartOverDialog";
import { TranslationBanner } from "../components/TranslationBanner";
import { navigate, sessionPagePath } from "../router";
import type { LiveSession } from "../useSession";

// The commands that have Claude write a Lesson, which the centre waits on.
const writingCommands: readonly SessionCommand["type"][] = [
  "learnAcceptBriefing",
  "openLesson",
  "openReviewLesson",
  "regenerateLesson",
  "addAnswerToLesson",
];

// What the centre shows: a Key idea's Lesson (or that it has none yet), or a Review lesson by its number.
type Selection = { ideaId: string } | { lessonNumber: number } | null;

const selectionOf = (lesson: Lesson | undefined): Selection =>
  lesson === undefined
    ? null
    : lesson.kind === "idea"
      ? { ideaId: lesson.ideaIds[0] ?? "" }
      : { lessonNumber: lesson.number };

// Learn past its Briefing: the Key ideas on the left (a Lesson is written when one without opens, and "Next lesson →"
// picks one by Grill's Statuses), then the Review lessons once every idea's Lesson is done; the selected Lesson in the
// centre, under the finished card once Learn is done; Ask Claude and the glossary on the right. `ideaId` (`?idea=`)
// is the idea to show first.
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
  const { learn: learnText, labels, shell } = useStrings();
  const { session } = view;
  const busy = view.busy !== null;
  const active = learn.stage === "active";
  const newest = learn.lessons.at(-1);

  const [selected, setSelected] = useState<Selection>(ideaId !== undefined ? { ideaId } : selectionOf(newest));
  // A newly written Lesson is selected at once.
  const [lessonCount, setLessonCount] = useState(learn.lessons.length);
  if (learn.lessons.length !== lessonCount) {
    setLessonCount(learn.lessons.length);
    if (learn.lessons.length > lessonCount) setSelected(selectionOf(newest));
  }

  // The Note for Claude being written, if any: "＋ Add", "✎", or "📌 Add as note" on an answer.
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);

  const open = (idea: KeyIdea) => {
    setSelected({ ideaId: idea.id });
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

  const openIdeaId = selected !== null && "ideaId" in selected ? selected.ideaId : undefined;
  const next = active ? pickNextIdea(session.ideas, learn, view.grill, openIdeaId) : undefined;
  const unlocked = isReviewUnlocked(learn, session.ideas);
  const nextReview = active && unlocked ? nextReviewGroup(learn, session.ideas) : undefined;
  const reviews = reviewLessonsOf(learn);

  const writing = view.busy !== null && writingCommands.includes(view.busy.command.type) ? view.busy : null;
  const selectedIdea =
    selected !== null && "ideaId" in selected ? session.ideas.find(({ id }) => id === selected.ideaId) : undefined;
  const lesson =
    selected === null
      ? undefined
      : "ideaId" in selected
        ? ideaLessonOf(learn, selected.ideaId)
        : learn.lessons.find(({ number }) => number === selected.lessonNumber);
  const doneCount = session.ideas.filter((idea) => {
    const written = ideaLessonOf(learn, idea.id);
    return written !== undefined && isLessonDone(written);
  }).length;
  const isSelected = (candidate: Selection) => JSON.stringify(candidate) === JSON.stringify(selected);

  return (
    <>
      <SessionTopBar
        mode="learn"
        session={session}
        busy={view.busy}
        subtitle={lesson?.content.title ?? shell.modeNames.learn}
        send={send}
        startOver={<StartOverButton mode="learn" view={view} send={send} />}
      />
      <TranslationBanner view={view} send={send} />
      <div className="learn-screen">
        <aside className="learn-ideas">
          <h3>{learnText.ideasDone(doneCount, session.ideas.length)}</h3>
          <ul className="idea-progress">
            {session.ideas.map((idea) => {
              const written = ideaLessonOf(learn, idea.id);
              const state =
                written === undefined
                  ? learnText.noLessonYet
                  : isLessonDone(written)
                    ? learnText.lessonDone
                    : learnText.lessonReady;
              const icon = written === undefined ? "○" : isLessonDone(written) ? "✓" : "📄";
              return (
                <li key={idea.id}>
                  <button
                    type="button"
                    className={isSelected({ ideaId: idea.id }) ? "learn-idea selected" : "learn-idea"}
                    title={learnText.ideaTitle(state, idea.description)}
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
              {learnText.nextLesson}
            </button>
          )}
          {reviews.length > 0 && (
            <ul className="idea-progress learn-reviews">
              {reviews.map((review, index) => (
                <li key={review.number}>
                  <button
                    type="button"
                    className={isSelected({ lessonNumber: review.number }) ? "learn-idea selected" : "learn-idea"}
                    onClick={() => setSelected({ lessonNumber: review.number })}
                  >
                    {isLessonDone(review) ? "✓" : "🧩"} {learnText.reviewLessonItem(index + 1)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {nextReview !== undefined && (
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={() => void send({ type: "openReviewLesson" })}
            >
              {learnText.nextReviewLesson}
            </button>
          )}
          {unlocked && <p className="muted">{learnText.everyLessonDone}</p>}
          <p className="learn-sheets">
            {writtenReferenceSheets(learn).map(({ path, from }) => (
              <a key={path} href={learnFilePath(session.id, path)} target="_blank" rel="noreferrer">
                {from === "idea" ? learnText.ideaSheetLink : `🧩 ${labels.referenceSheetTitles.review}`}
              </a>
            ))}
          </p>
        </aside>
        <section className="learn-centre">
          <ErrorBanner mode="learn" view={view} send={send} />
          {learn.stage === "finished" && <FinishedCard view={view} learn={learn} />}
          {writing !== null ? (
            <p className="muted">
              ⏳ {writing.message}
              {learnText.writingTime}
            </p>
          ) : lesson !== undefined ? (
            <LessonView
              key={lesson.number}
              session={session}
              learn={learn}
              lesson={lesson}
              onOpenIdea={(openedIdea) => setSelected({ ideaId: openedIdea })}
              busy={busy}
              send={send}
            />
          ) : selectedIdea !== undefined ? (
            <p className="muted">
              {learnText.noLessonOnBefore}
              <MathText text={selectedIdea.title} glossary={session.glossary} />
              {learnText.noLessonOnAfter}
            </p>
          ) : (
            learn.stage !== "finished" && <p className="muted">{learnText.pickIdea}</p>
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
              actions={(index, asked) => (
                <p className="side-answer-actions">
                  {active && lesson !== undefined && (
                    <button
                      type="button"
                      className="link-button"
                      title={learnText.addToLessonTitle(lesson.content.title)}
                      disabled={busy}
                      onClick={() =>
                        void send({ type: "addAnswerToLesson", lessonNumber: lesson.number, sideQuestionIndex: index })
                      }
                    >
                      {learnText.addToLesson}
                    </button>
                  )}{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setNoteDraft({ text: asked.simpler ?? asked.answer })}
                  >
                    {learnText.addAsNote}
                  </button>
                </p>
              )}
            />
          </div>
          <div className="learn-notes">
            <NotesForClaude
              session={session}
              busy={view.busy}
              send={send}
              draft={noteDraft}
              onDraft={setNoteDraft}
              firstIdeaId={lesson?.kind === "idea" ? lesson.ideaIds[0] : undefined}
            />
          </div>
          <div className="learn-glossary">
            <h3>{shell.glossary.heading}</h3>
            <GlossaryList glossary={session.glossary} editable={{ busy, send }} />
          </div>
        </aside>
      </div>
    </>
  );
}

// Learn done: every Lesson and Review lesson, each with its saved page, the reference sheets, and on to Grill.
function FinishedCard({ view, learn }: { view: SessionView; learn: LearnProgress }): ReactElement {
  const { learn: learnText, labels } = useStrings();
  const { session } = view;
  return (
    <section className="learn-finished">
      <h2>{learnText.finishedHeading}</h2>
      <p>{learnText.finishedText}</p>
      <ul>
        {learn.lessons.map((lesson) => (
          <li key={lesson.number}>
            <MathText text={lesson.content.title} />{" "}
            <a href={learnFilePath(session.id, `lessons/${lesson.fileName}`)} target="_blank" rel="noreferrer">
              {learnText.lessonPageLink}
            </a>
          </li>
        ))}
      </ul>
      <p className="learn-sheets">
        {writtenReferenceSheets(learn).map(({ path, from }) => (
          <a key={path} href={learnFilePath(session.id, path)} target="_blank" rel="noreferrer">
            {labels.referenceSheetTitles[from]}
          </a>
        ))}
      </p>
      <button type="button" className="primary-button" onClick={() => navigate(sessionPagePath(session.id, "grill"))}>
        {learnText.grillMe}
      </button>
    </section>
  );
}
