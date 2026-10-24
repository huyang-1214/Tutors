# 09: Final rounds, Finished and Summary

**What to build:** When every Key idea is understood, "Start the Final round →" builds Final rounds: up to five Grill-level Questions each connecting 2–3 ideas, spread evenly, covering ideas not yet covered in this series (several Final rounds if needed). Passing needs every Verdict correct and unhinted; failed ideas drop to partial at Apply and Grill returns to normal Rounds. Passing with every idea covered makes Grill Finished and writes the Summary automatically. "📝 Summary so far" writes it on demand at any time after the Briefing. Spec: `.scratch/grill-mode/spec.md` (slice 7); rules per guidance/01-PRODUCT.md §1.3, prompts per 03-CLAUDE-INTEGRATION.md §3.6 (final buildRound, summarize), UI per 04-UI.md (SummaryScreen).

**Blocked by:** 07 (Hints and Give up), 08 (Next Round with follow-ups)

**Status:** ready-for-agent

- [ ] Rules (table-driven): Final round only when every idea is understood; slot grouping 2–3 ideas, even spread, lone leftover paired; several Final rounds in a row for many ideas; pass = all correct and unhinted; fail → failed ideas partial at Level 3, stage back to `active`; pass with all covered → `finished`
- [ ] Stage moves briefing → active → final → finished; the Round screen shows the "Final round" tag and its explanation
- [ ] Finishing writes the Summary automatically; progress is saved before the Summary call, and a Summary failure keeps the grade
- [ ] "📝 Summary so far" sends `writeSummary` (Grill carries on), replacing any older Summary
- [ ] Summary screen shows "🎉 Finished" or "📝 Summary so far" with every section the guide lists; the Summary is also rendered as Markdown in the Session's Grill folder, and removed when no Summary exists
- [ ] Summary reply must give exactly one takeaway per idea id (hard check)
- [ ] API-seam test: full Grill from Briefing to Finished, including one failed Final round
