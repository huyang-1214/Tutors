# 13: Add to this lesson

**What to build:** "📘 Add to this lesson" on an Ask Claude answer rewrites the open Lesson or Review lesson with that answer's point worked in ("Rewriting your lesson with that answer…"). The sections that changed are marked "✚ added from your question". The Quiz is written anew, so its answers reset. Spec: `.scratch/learn-mode/spec.md` (slice 26 Add part; Learn rules: Add to this lesson); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (rewrite), UI per 04-UI.md (SideQuestions, LessonView).

**Blocked by:** 07 (Ask Claude in Learn), 05 (Quiz)

**Status:** ready-for-agent

- [x] `addAnswerToLesson {lessonNumber, sideQuestionIndex}` (Learn active only): rewrite prompt copied exactly, with "Your simpler version of it:" only when a simpler text exists, the lesson as it stands, review connection rules for reviews, Notes, glossary; runs as the lesson / reviewLesson step with their checks, plus the soft check that at least one section has `addedFromQuestion`
- [x] Number and file name kept; Quiz re-shuffled and answers reset; saved page re-rendered with the "✚ added from your question" marks
- [x] "📘 Add to this lesson" on Learn answers while active and a Lesson is open, with the guide's tooltip naming the Lesson
- [x] LessonView shows the "✚ added from your question" pill on marked sections
- [x] `fakeClaudeScript` handles the rewrite (marks one section)
- [x] API-seam tests: prompt contents (with and without simpler text), marks saved, answers reset, refusal when finished or the index is stale

## Comments

- 2026-10-25: Done. Notes:
  - **Schemas and contexts**:
    - `lessonRewriteReplySchema` and `reviewLessonRewriteReplySchema` extend the lesson and review replies so each section may carry `addedFromQuestion`.
    - The `lesson` and `reviewLesson` step contexts gain an optional `addingAnswerTo` (the question). Scripts and fake Claude use it to tell a rewrite apart; fake Claude marks its first section.
  - **Prompt** (`LearnTutor.rewriteLesson`, run as the `lesson` or `reviewLesson` step in Learn's current conversation):
    - It follows the guide's lines. The "Step:" line reads `rewrite lesson N (key idea iN)` or `(a review lesson on i1, i2)`.
    - "Your simpler version of it: …" appears only when the answer has one. The question, answer and simpler text are each collapsed to one line, and "The lesson as it stands" is the content as JSON.
    - My reading of the guide's "(review: keep connection rules)": a review gets the review prompt's two rule lines, after the marking line.
    - Then come the quiz line, the Notes for the Lesson's ideas and the glossary line. The guide gives no "Return the lesson JSON." line for a rewrite, so there is none.
  - **Checks**:
    - Hard: the step's own checks (quiz, plus the review check for reviews).
    - Soft: at least one marked section ("no section has addedFromQuestion: true; set it on each section that now carries the answer's point.", my wording), then the word counts.
  - **Command** `addAnswerToLesson`:
    - Busy "Rewriting your lesson with that answer…".
    - Refusals: `lessonToRewrite`'s ("There is no lesson N.", and once finished "Lessons can be written again only while Learn is going."), and "There is no such Side question." for a stale index.
    - It saves through ticket 12's `lessonRewritten` event: same number and page, Quiz re-shuffled, answers reset. The marks are kept, since they are part of the new content.
  - **Web**:
    - "📘 Add to this lesson" sits under each Learn answer, before "📌 Add as note", while Learn is active and a Lesson is open. Its tooltip names the Lesson ("Rewrite “<title>” with this answer worked in and marked. Its quiz is written anew, so its answers reset."), and it is disabled while busy.
    - Marked sections show `.added-pill` in the app and `.added` on saved pages.
    - `writingCommands` includes `addAnswerToLesson`.
  - **Tests**: `server/api/addToLesson.test.ts` (7):
    - the exact prompt, the marks saved and the saved page's pill;
    - the simpler line;
    - the soft-check retry;
    - a Review lesson rewritten with its rule lines;
    - refusals: stale index, unknown Lesson, and once finished.
    The busy-rule test lists the new button.
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders): "📘 Add to this lesson" on an answer rewrote the open Lesson and marked "What it says" with the pill. The Quiz came back unanswered.
