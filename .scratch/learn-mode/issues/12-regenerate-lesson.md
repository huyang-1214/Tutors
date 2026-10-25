# 12: Regenerate lesson

**What to build:** "↻ Regenerate lesson" rewrites a Lesson or Review lesson from the Documents after a confirmation ("Writing your lesson again…"). It runs in a fresh Claude conversation, following the learner's Notes, and resets the Quiz answers. Learn carries on in the new conversation, and the old one's transcript is deleted. Spec: `.scratch/learn-mode/spec.md` (slice 26 Regenerate part; Learn rules: Regenerate); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (Regenerate line), UI per 04-UI.md (LessonView footer).

**Blocked by:** 11 (Notes for Claude)

**Status:** ready-for-agent

- [x] `regenerateLesson {lessonNumber}` (idea or Review lesson, Learn active only): runs with no conversation id (`/teach ` + fresh context), the Regenerate line, Notes; the Lesson being regenerated is left out of "Lessons done so far"
- [x] On success: content and Quiz replaced, number and file name kept, answers reset, added-from-question marks gone, Quiz re-shuffled; Learn's conversation id becomes the new one and the old transcript is deleted; saved page re-rendered
- [x] On failure: Learn keeps the old conversation and Lesson; error with Retry
- [x] LessonView footer (active) "↻ Regenerate lesson" with the guide's tooltip and confirm "Write this lesson again in a fresh conversation, with your notes? Its quiz answers reset." "↻ Regenerate" / "Cancel"
- [x] A regenerated idea Lesson becomes un-done until its Quiz is answered again (blocking "Review lesson →" per 09)
- [x] API-seam tests: the request has no conversation id and starts with `/teach `, transcript swap, failure keeps the old id, Notes in the prompt

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Rules**:
    - New event `lessonRewritten { lessonNumber, content, quiz }`. It keeps the Lesson's number, kind, ideas, `createdAt` and `fileName`, and takes the new content. The Quiz is shuffled with the same seed and has no answers. Any `addedFromQuestion` marks go, since they belonged to the old content.
    - `lessonToRewrite(learn, lessonNumber)` refuses with "Lessons can be written again only while Learn is going." or "There is no lesson N.". **Ticket 13 reuses both for Add to this lesson.**
  - **Tutor**: `writeLesson` and `writeReviewLesson` take `regenerate?: boolean`. It adds the guide's Regenerate line just before the Notes lines (`regenerateLines`).
  - **Command** `regenerateLesson` (busy "Writing your lesson again…"):
    - It calls the tutor with no conversation id, so the step caller adds `/teach ` and the fresh-conversation context.
    - An idea Lesson leaves itself out of "Lessons done so far". A Review lesson finds its "k of n" by matching its ideas to the plan (`reviewPlace`).
    - On success it saves the new conversation id, then deletes the old conversation's transcript. On failure nothing is saved, and Retry re-sends the same command.
  - **Done-ness**: as the spec decided, it is derived, so a regenerated idea Lesson is no longer done:
    - "Review lesson →" is locked again;
    - Review lessons already written still take answers;
    - Learn finishes only once that Lesson is answered again. The test covers this, which closes ticket 09's open note.
  - **Web**:
    - LessonView now takes `busy` in place of `quizLocked` and works out the lock itself.
    - The footer gets " · ↻ Regenerate lesson" while Learn is active, with the guide's tooltip. The confirm is inline (`.lesson-regenerate-confirm`): the guide's question, a danger "↻ Regenerate" and "Cancel".
    - `writingCommands` in LearnScreen includes `regenerateLesson`, so the centre shows "⏳ Writing your lesson again… (usually 30–70 seconds)".
    - The busy-rule test lists "↻ Regenerate lesson" as disabled while busy.
  - **Tests**: `server/api/regenerate.test.ts` (5):
    - the idea Lesson: prompt, number/page kept, answers reset, conversation swap, old transcript deleted, saved page re-rendered;
    - failure keeping everything;
    - a Review lesson regenerated, and an idea Lesson regenerated after the review keeping Learn from finishing;
    - refusals: unknown Lesson, and once finished.
  - **Not clicked through in a browser**: the confirm has no jsdom test of its own beyond the busy rule.
