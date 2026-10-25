# 09: Final rounds, Finished and Summary

**What to build:** When every Key idea is understood, "Start the Final round →" builds Final rounds: up to five Grill-level Questions each connecting 2–3 ideas, spread evenly, covering ideas not yet covered in this series (several Final rounds if needed). Passing needs every Verdict correct and unhinted; failed ideas drop to partial at Apply and Grill returns to normal Rounds. Passing with every idea covered makes Grill Finished and writes the Summary automatically. "📝 Summary so far" writes it on demand at any time after the Briefing. Spec: `.scratch/grill-mode/spec.md` (slice 7); rules per guidance/01-PRODUCT.md §1.3, prompts per 03-CLAUDE-INTEGRATION.md §3.6 (final buildRound, summarize), UI per 04-UI.md (SummaryScreen).

**Blocked by:** 07 (Hints and Give up), 08 (Next Round with follow-ups)

**Status:** ready-for-agent

- [x] Rules (table-driven): Final round only when every idea is understood; slot grouping 2–3 ideas, even spread, lone leftover paired; several Final rounds in a row for many ideas; pass = all correct and unhinted; fail → failed ideas partial at Level 3, stage back to `active`; pass with all covered → `finished`
- [x] Stage moves briefing → active → final → finished; the Round screen shows the "Final round" tag and its explanation
- [x] Finishing writes the Summary automatically; progress is saved before the Summary call, and a Summary failure keeps the grade
- [x] "📝 Summary so far" sends `writeSummary` (Grill carries on), replacing any older Summary
- [x] Summary screen shows "🎉 Finished" or "📝 Summary so far" with every section the guide lists; the Summary is also rendered as Markdown in the Session's Grill folder, and removed when no Summary exists
- [x] Summary reply must give exactly one takeaway per idea id (hard check)
- [x] API-seam test: full Grill from Briefing to Finished, including one failed Final round

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - **Final round planning** (`planNextRound`, once no idea is missed, partial or unseen), filling gaps the guide leaves:
    - A *series* is the Final rounds since the last normal Round. A failed Final round sends Grill back to normal Rounds, so a new series covers every idea again.
    - Each Final round takes up to 15 ideas not yet covered in the series (5 Questions × 3), in Briefing order. It uses as few Questions as hold them, with sizes as even as possible and the larger groups first: 4 ideas → 2+2, 5 → 3+2, 7 → 3+2+2, 12 → 3×4.
    - "Up to 5 Questions" could also be read as "as many Questions as possible" (12 → 3,3,2,2,2). I chose the fewer-Questions reading to match Learn's Review-lesson grouping ("as few groups as fit, as even as possible").
    - So several Final rounds happen only past 15 ideas, and a lone leftover only then, e.g. the 16th idea. It is paired with the first other idea in Briefing order.
    - A Session with a single Key idea gets a one-idea Final Question, since there's nothing to pair it with.
  - **Final round answers**:
    - Each idea short of correct-and-unhinted drops to partial at Apply as soon as its Question closes, so the side panel shows it at once.
    - The stage changes only when the Round's last Question closes: any failure → `active`; passed with every idea covered → `finished`; passed with ideas left → stays `final`, and "Start the Final round →" builds the next one.
    - A Give up always fails the Round, so only `answer` can finish Grill.
    - The buildRound step context gained `kind`; prompts use the guide's `Step: final round N.` with the global Round number.
  - **Summary**:
    - `summarize` takes the Grill progress. Its context is `{finished, ideas: {id, title, status}[]}`, its hard check is one takeaway per idea id, and takeaways are stored in Briefing order.
    - `writeSummary` is refused before Grill passes its Briefing ("Start Grill from the Briefing first.", same wording as `nextRound`).
    - When the closing Answer finishes Grill, the Verdicts are saved first. A Summary failure is rethrown as `RetryWithCommandError({type: "writeSummary"})`, which the service now stores as the error's command. Ticket 19 can build on it.
  - **`grill/summary.md`**:
    - The store re-renders it on every `write` and `writeGrill` from live progress plus the stored overview and takeaways, so Statuses and history stay current.
    - An overview written mid-way can therefore lag behind the Statuses next to it until the next Summary.
    - It is removed when Grill has no Summary. Only Start over (ticket 16) can reach that.
  - **Mistakes and corrections** lists every closed Question that `wasQuestionMissed` (the guide's grillLimits name): any Verdict counting short of correct, a correct Answer after a Hint included. "📘 Learn this" in the Learn spec can reuse it.
  - Status icons and Verdict labels moved to `shared/levels.ts`; `ideaStandingOf` in `shared/grillLimits.ts` gives an idea's Status and Level (unseen at Warm-up by default).
  - **Not done here**:
    - "⧉ Copy as new session" on the Finished screen is left to ticket 17, which lists it.
    - "＋ New session" and "← Back to Grill home" both go to `/`, where the new-Session form lives.
  - **Windows flake fixed** in passing: the atomic rename now retries briefly on EPERM/EACCES/EBUSY.
    - The suite already failed about 1 run in 6 when a view read held `session.json` open during a write.
    - This ticket adds reads to every write, and the events stream does the same in the real app.
  - **Checked by running the app** (`--fake-claude`, Sessions played through the API):
    - With every idea understood the button reads "Start the Final round →". The Final round shows its tag and explanation, two Grill-level Questions on 3 + 2 ideas.
    - A failed Final round showed the failed ideas 🟡 partial · Apply and "Next round →".
    - "📝 Summary so far" and "← Back to questions" worked. A finished Grill opens on "🎉 Finished" with every section, and `summary.md` was written.
