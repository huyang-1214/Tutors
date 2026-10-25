# 08: Next Round with follow-ups

**What to build:** Once every Question in a Round is closed, "Next round →" builds the next Round: missed ideas first, then partial, then unseen, at each idea's current Level, with follow-ups that come at an idea from a new angle (the prompt lists what was asked before, the Answer and the Verdict). Understood ideas stay out. Spec: `.scratch/grill-mode/spec.md` (slice 6); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (buildRound "Asked before…" lines).

**Blocked by:** 06 (Answer, Verdict and feedback)

**Status:** ready-for-agent

- [x] "Next round →" appears only when every Question is closed and sends `nextRound`; busy message "Building the next round…"
- [x] Planning (rules, table-driven) orders missed → partial → unseen, Briefing order within each, max 5, Levels carried over, understood ideas excluded
- [x] The buildRound prompt lists, under each idea asked before, each earlier Question with its Answer and Verdict, and the new-angle instruction
- [x] Question ids follow `r<round>q<n>`
- [x] API-seam test plays two Rounds and asserts order, Levels and the "Asked before" lines in the recorded request

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - Planning was already in the rules from ticket 05 (its table tests cover order, the cap of five, Levels and leaving understood ideas out); this ticket adds a `roundBuilt` test for Round 2. The API test can't show an understood idea left out: two Rounds from Warm-up never reach Apply.
  - `nextRound` reads Grill, refuses before the Briefing is accepted ("Start Grill from the Briefing first.", my wording: the guide gives none; only `acceptBriefing` starts Round 1), dry-runs `planNextRound` (an open Question → "Answer every question in this round first."), then shares one `buildRound` helper with `acceptBriefing`.
  - `tutor.buildRound` now takes `earlierRounds` (Grill's Rounds so far). Under each idea line it writes one `Asked before on <id>: "<q>". Answer: "<a>" (<verdict>).` per earlier closed Question that tested the idea, oldest first, across every Round kind, so ticket 09's Final rounds get the history too. Gaps the guide leaves, filled as follows:
    - The Verdict is the counted one (`countedVerdict`), so a correct Answer after a Hint reads `(partial)`, keeping the guide's exact format.
    - A Give up has no Answer, so it reads `Answer: "I don't know" (gave-up).`
    - Whitespace in the Question and Answer is collapsed to one space to keep each on its line. Quotes inside an Answer are left as typed.
  - Ticket 09: the button always says "Next round →", and once every idea is understood the server refuses with "Every key idea is understood." until 09 adds "Start the Final round →" and Final planning.
  - The Round screen scrolls its centre column to the top when a new Round arrives (otherwise it opened where the last Round was scrolled to). Fake Claude says "another thing" in Rounds after the first.
  - Checked by running the app (`--fake-claude`): with two Questions open there is no button. After answering them, "Next round →" built Round 2 in the order: the missed ideas 1, 3 and 4, then the partial ideas 2 and 5, with idea 5 at Explain. Giving up on all of Round 2 built Round 3, all at Warm-up, opening at its top.
