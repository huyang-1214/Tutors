# 07: Hints and Give up

**What to build:** On an open Question the learner can ask for up to three Hints, each more detailed and never pointing at a page; a correct Answer given after a Hint counts only as partial and says so. "I don't know" shows a kind, full explanation with its quote and counts as wrong. Spec: `.scratch/grill-mode/spec.md` (slice 5); prompts per guidance/03-CLAUDE-INTEGRATION.md §3.6 (hint, explain, grade-after-hint line), UI per 04-UI.md (QuestionCard).

**Blocked by:** 06 (Answer, Verdict and feedback)

**Status:** ready-for-agent

- [ ] "Hint (k left)" sends `hint`; Hints show as "💡 Hint k: …" with "⏳ Thinking of a hint…" while busy; after three, the button is disabled with the guide's tooltip and the server rejects a fourth (409)
- [ ] Grading after a Hint includes the earlier Hints and the guide's "grade the answer itself" line; the app caps a hinted correct Verdict at partial (rules test)
- [ ] Feedback for correct-but-hinted shows " (with a hint, so it counts as partial)"
- [ ] "I don't know" sends `giveUp`; the card shows "— I don't know —" with "⏳ Explaining…", then the explanation and quote; the Verdict is gave-up, Status missed, Level −1 (rules test)
- [ ] API-seam tests: Hint cap, hinted-correct → partial, give-up path
