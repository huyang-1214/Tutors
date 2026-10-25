# 10: Learn Start over, Delete and Restore

**What to build:** "↺ Start over" on Learn screens resets Learn to its Briefing after a confirmation. It cancels Learn's work in progress and deletes the whole `learn/` folder and Learn's Claude conversation transcript. Grill, the Key ideas, the glossary and Notes stay untouched. Delete, Restore (including from another folder) and restart keep Learn's Lessons and progress. Spec: `.scratch/learn-mode/spec.md` (slice 25; Learn rules: Start over, Restore from elsewhere; Deviations: Learn Start over keeps Notes); UI per guidance/04-UI.md (StartOverDialog).

**Blocked by:** 04 (Saved Lesson pages)

**Status:** ready-for-agent

- [ ] `learnStartOver`: cancels every Learn command (via `modes.ts`), deletes Learn's transcript, `deleteLearnFolder`, writes Learn at the Briefing; no Claude call; Grill and `session.json` untouched; refused before Learn starts (after cancelling a running `learnStart`)
- [ ] Start over dialog for Learn: "↺ Start Learn over?", Kept "documents, directions, key ideas, glossary and your notes for Claude, and everything in Grill.", the guide's Learn Deleted line; button stays enabled while busy; shown only when Learn has progress
- [ ] Delete with folder removes Learn's transcript with the rest (already covered by the projects-folder removal); keep-folder Delete and Restore bring Learn back with its Lessons
- [ ] Restore from elsewhere drops Learn's conversation id (02) and re-renders `learn/`; the next Learn call gets `/teach ` and the fresh-conversation context
- [ ] Restart resumes Learn where it was (same conversation id)
- [ ] API-seam tests: Start over mid-Lesson write cancels it and leaves Grill alone; files gone; Restore from elsewhere then a Lesson starts a fresh conversation; jsdom test for the Learn dialog text
