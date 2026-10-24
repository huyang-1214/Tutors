# 16: Start over (Grill)

**What to build:** "↺ Start over" (shown once Grill has progress) opens a confirmation listing what is kept and deleted; confirming cancels Grill's queued and running commands, deletes every Round, Answer, Side question, the Summary and Grill's Claude conversation transcript, and returns to the saved Briefing with every idea unseen at Warm-up, with no Claude call. Spec: `.scratch/grill-mode/spec.md` (slice 14); UI per guidance/04-UI.md (StartOverDialog), transcript rules per 02-ARCHITECTURE.md §2.6.

**Blocked by:** 06 (Answer, Verdict and feedback)

**Status:** ready-for-agent

- [ ] Dialog text and buttons as the guide gives them for Grill; Cancel autofocused; Escape or outside click cancels
- [ ] `startOver` aborts Grill's queued and running commands first; a cancelled call is not shown as an error
- [ ] Rules reset ideas to unseen Level 1 and stage to `briefing`; Grill progress keeps nothing else; the Summary Markdown file is removed
- [ ] Only that conversation's transcript files are deleted and the stored id dropped; the next call gets the fresh-conversation prefix
- [ ] Documents, Directions, Key ideas and Session glossary are untouched
- [ ] API-seam test: Start over mid-Round (with a grade in flight) leaves a clean Briefing and the transcript gone
