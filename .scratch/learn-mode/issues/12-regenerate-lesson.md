# 12: Regenerate lesson

**What to build:** "↻ Regenerate lesson" rewrites a Lesson or Review lesson from the Documents after a confirmation ("Writing your lesson again…"). It runs in a fresh Claude conversation, following the learner's Notes, and resets the Quiz answers. Learn carries on in the new conversation, and the old one's transcript is deleted. Spec: `.scratch/learn-mode/spec.md` (slice 26 Regenerate part; Learn rules: Regenerate); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (Regenerate line), UI per 04-UI.md (LessonView footer).

**Blocked by:** 11 (Notes for Claude)

**Status:** ready-for-agent

- [ ] `regenerateLesson {lessonNumber}` (idea or Review lesson, Learn active only): runs with no conversation id (`/teach ` + fresh context), the Regenerate line, Notes; the Lesson being regenerated is left out of "Lessons done so far"
- [ ] On success: content and Quiz replaced, number and file name kept, answers reset, added-from-question marks gone, Quiz re-shuffled; Learn's conversation id becomes the new one and the old transcript is deleted; saved page re-rendered
- [ ] On failure: Learn keeps the old conversation and Lesson; error with Retry
- [ ] LessonView footer (active) "↻ Regenerate lesson" with the guide's tooltip and confirm "Write this lesson again in a fresh conversation, with your notes? Its quiz answers reset." "↻ Regenerate" / "Cancel"
- [ ] A regenerated idea Lesson becomes un-done until its Quiz is answered again (blocking "Review lesson →" per 09)
- [ ] API-seam tests: the request has no conversation id and starts with `/teach `, transcript swap, failure keeps the old id, Notes in the prompt
