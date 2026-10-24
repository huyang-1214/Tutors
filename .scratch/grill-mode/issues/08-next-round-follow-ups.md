# 08: Next Round with follow-ups

**What to build:** Once every Question in a Round is closed, "Next round →" builds the next Round: missed ideas first, then partial, then unseen, at each idea's current Level, with follow-ups that come at an idea from a new angle (the prompt lists what was asked before, the Answer and the Verdict). Understood ideas stay out. Spec: `.scratch/grill-mode/spec.md` (slice 6); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (buildRound "Asked before…" lines).

**Blocked by:** 06 (Answer, Verdict and feedback)

**Status:** ready-for-agent

- [ ] "Next round →" appears only when every Question is closed and sends `nextRound`; busy message "Building the next round…"
- [ ] Planning (rules, table-driven) orders missed → partial → unseen, Briefing order within each, max 5, Levels carried over, understood ideas excluded
- [ ] The buildRound prompt lists, under each idea asked before, each earlier Question with its Answer and Verdict, and the new-angle instruction
- [ ] Question ids follow `r<round>q<n>`
- [ ] API-seam test plays two Rounds and asserts order, Levels and the "Asked before" lines in the recorded request
