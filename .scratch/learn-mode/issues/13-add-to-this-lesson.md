# 13: Add to this lesson

**What to build:** "📘 Add to this lesson" on an Ask Claude answer rewrites the open Lesson or Review lesson with that answer's point worked in ("Rewriting your lesson with that answer…"). The sections that changed are marked "✚ added from your question". The Quiz is written anew, so its answers reset. Spec: `.scratch/learn-mode/spec.md` (slice 26 Add part; Learn rules: Add to this lesson); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (rewrite), UI per 04-UI.md (SideQuestions, LessonView).

**Blocked by:** 07 (Ask Claude in Learn), 05 (Quiz)

**Status:** ready-for-agent

- [ ] `addAnswerToLesson {lessonNumber, sideQuestionIndex}` (Learn active only): rewrite prompt copied exactly, with "Your simpler version of it:" only when a simpler text exists, the lesson as it stands, review connection rules for reviews, Notes, glossary; runs as the lesson / reviewLesson step with their checks, plus the soft check that at least one section has `addedFromQuestion`
- [ ] Number and file name kept; Quiz re-shuffled and answers reset; saved page re-rendered with the "✚ added from your question" marks
- [ ] "📘 Add to this lesson" on Learn answers while active and a Lesson is open, with the guide's tooltip naming the Lesson
- [ ] LessonView shows the "✚ added from your question" pill on marked sections
- [ ] `fakeClaudeScript` handles the rewrite (marks one section)
- [ ] API-seam tests: prompt contents (with and without simpler text), marks saved, answers reset, refusal when finished or the index is stale
