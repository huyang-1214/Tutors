# 10: Learn Start over, Delete and Restore

**What to build:** "↺ Start over" on Learn screens resets Learn to its Briefing after a confirmation. It cancels Learn's work in progress and deletes the whole `learn/` folder and Learn's Claude conversation transcript. Grill, the Key ideas, the glossary and Notes stay untouched. Delete, Restore (including from another folder) and restart keep Learn's Lessons and progress. Spec: `.scratch/learn-mode/spec.md` (slice 25; Learn rules: Start over, Restore from elsewhere; Deviations: Learn Start over keeps Notes); UI per guidance/04-UI.md (StartOverDialog).

**Blocked by:** 04 (Saved Lesson pages)

**Status:** ready-for-agent

- [x] `learnStartOver`: cancels every Learn command (via `modes.ts`), deletes Learn's transcript, `deleteLearnFolder`, writes Learn at the Briefing; no Claude call; Grill and `session.json` untouched; refused before Learn starts (after cancelling a running `learnStart`)
- [x] Start over dialog for Learn: "↺ Start Learn over?", Kept "documents, directions, key ideas, glossary and your notes for Claude, and everything in Grill.", the guide's Learn Deleted line; button stays enabled while busy; shown only when Learn has progress
- [x] Delete with folder removes Learn's transcript with the rest (already covered by the projects-folder removal); keep-folder Delete and Restore bring Learn back with its Lessons
- [x] Restore from elsewhere drops Learn's conversation id (02) and re-renders `learn/`; the next Learn call gets `/teach ` and the fresh-conversation context
- [x] Restart resumes Learn where it was (same conversation id)
- [x] API-seam tests: Start over mid-Lesson write cancels it and leaves Grill alone; files gone; Restore from elsewhere then a Lesson starts a fresh conversation; jsdom test for the Learn dialog text

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Cancelling**: `commandsCancelledBy` in `shared/modes.ts` now has `learnStartOver` cancelling every Learn command, as `startOver` cancels Grill's.
  - **Command** `learnStartOver` (no Claude call), in order:
    1. Delete Learn's transcript, if Learn has a conversation.
    2. `store.deleteLearnFolder`, which removes `learn/` whole.
    3. Write Learn back at the Briefing.
    Writing Learn renders `learn/assets/lesson.css` again, so after a Start over `learn/` holds just `learn.json` and the stylesheet. It is refused before Learn starts ("Learn hasn't started yet."). `session.json` is never written, so the Key ideas, glossary and Notes stay as they are.
  - **Web**:
    - `StartOverButton` takes `mode` (default `"grill"`), and each Mode's dialog text, command and progress check sit in one table (`startOvers`). The private `StartOverDialog` folded into the button.
    - The button is shown once that Mode is past its Briefing or has a Side question.
    - The Learn Briefing and the LearnScreen pass it in the top bar's `startOver` slot. It stays usable while busy, which `busyRule.test.tsx`'s Learn case now pins.
  - **Delete, Restore, restart**: these needed no new code beyond ticket 02's `copyIn` and ticket 04's re-render; the tests confirm them.
  - **Tests**: `server/api/learnStartOver.test.ts` (7):
    - back at the Briefing with no call, `learn/lessons` and Learn's transcript gone, Grill's transcript and Grill unchanged;
    - a gated Lesson write cancelled and never landing;
    - the next Learn call starting with `/teach `;
    - refused before Learn starts;
    - keep-folder Delete and Restore;
    - restart resuming the same conversation;
    - restore from elsewhere starting a fresh conversation, with the saved pages copied.
    Two Learn cases were added to `StartOverDialog.test.tsx`.
  - **Not clicked through in a browser**: the dialog's text and command are pinned by the jsdom tests, and the flow by the API tests.
