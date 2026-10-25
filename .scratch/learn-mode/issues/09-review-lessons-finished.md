# 09: Review lessons and Learn Finished

**What to build:** Once every idea's Lesson is done, "Review lesson →" writes Review lessons ("Writing your review lesson…"). Each one connects a group of up to six ideas. Every section connects 2–3 of them, every idea of the group is covered, and every quiz question involves at least two ideas. When every Lesson and every Review lesson is done, Learn is Finished and the "🎉 Learn finished" card appears. Spec: `.scratch/learn-mode/spec.md` (slice 24; Learn rules: Review lessons, Finished; Deviations: Finished is stricter, single-idea Sessions); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (reviewLesson, review check), UI per 04-UI.md (LearnScreen).

**Blocked by:** 05 (Quiz), 06 (Next lesson and links between Modes)

**Status:** ready-for-agent

- [ ] `planReviewLessons`: as few groups of ≤6 as possible, in Briefing order, as even as possible, larger first (7 → 4+3, 13 → 5+4+4); one Key idea → no Review lessons
- [ ] `isReviewUnlocked` (every idea Lesson done now) and `nextReviewGroup`; `openReviewLesson` refused while locked or when every group has a Review lesson
- [ ] Review lesson prompt copied exactly ("Step: review lesson k of n.", connection lines, referenceEntries line, Notes once 11 lands, glossary); reply with sections 1–8 each with `ideaIds`, quiz items with `ideaIds`; hard review check and quiz check, soft word-count check
- [ ] Review lessons already written stay open and answerable if an idea Lesson becomes un-done
- [ ] Finished when every idea Lesson and every planned Review lesson is done; Regenerate/Add (12, 13) and quizzes lock once finished
- [ ] LearnScreen: review list "🧩/✓ Review lesson k", "Review lesson →" (no next idea, active), "Every key idea's lesson is done.", "Connects: …" on review sections; finished card with lesson list ("page" links), sheets and "🔥 Grill me"; "How it all fits together" sheet now fills
- [ ] `fakeClaudeScript` writes Review lessons passing the review check
- [ ] Rules tests for grouping (1–15 ideas) and Finished (including an un-done Lesson blocking it); API-seam test of a full Learn from Briefing to Finished
