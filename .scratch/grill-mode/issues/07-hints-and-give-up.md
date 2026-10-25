# 07: Hints and Give up

**What to build:** On an open Question the learner can ask for up to three Hints, each more detailed and never pointing at a page; a correct Answer given after a Hint counts only as partial and says so. "I don't know" shows a kind, full explanation with its quote and counts as wrong. Spec: `.scratch/grill-mode/spec.md` (slice 5); prompts per guidance/03-CLAUDE-INTEGRATION.md §3.6 (hint, explain, grade-after-hint line), UI per 04-UI.md (QuestionCard).

**Blocked by:** 06 (Answer, Verdict and feedback)

**Status:** ready-for-agent

- [x] "Hint (k left)" sends `hint`; Hints show as "💡 Hint k: …" with "⏳ Thinking of a hint…" while busy; after three, the button is disabled with the guide's tooltip and the server rejects a fourth (409)
- [x] Grading after a Hint includes the earlier Hints and the guide's "grade the answer itself" line; the app caps a hinted correct Verdict at partial (rules test)
- [x] Feedback for correct-but-hinted shows " (with a hint, so it counts as partial)"
- [x] "I don't know" sends `giveUp`; the card shows "— I don't know —" with "⏳ Explaining…", then the explanation and quote; the Verdict is gave-up, Status missed, Level −1 (rules test)
- [x] API-seam tests: Hint cap, hinted-correct → partial, give-up path

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - Rules: new events `hintGiven {questionId, hint}` and `gaveUp {questionId, explanation, quote}`, and a new export `questionToHint(progress, questionId)`: the dry run before a hint call (unknown or closed Question, or three Hints already → rule error "No hints left: answer, or say you don't know."). Give up's dry run is `questionToAnswer`. Both closing events go through one helper, so ticket 09's Final-round pass/fail has a single place to hook in.
  - A Give up stores the explanation as the Question's `feedback` (and the quote as `quote`), so ticket 11's Simplify on feedback works for it unchanged. Verdicts are `gave-up` per tested idea; `answer` stays absent, which is how the card knows to echo "— I don't know —".
  - Step contexts: hint `{questionId, question, hintNumber, hints}` (hints = the earlier ones); explain `{questionId, question, ideas: [{id, title, sources}]}`. Both replies take `newGlossaryTerms`. Fake Claude numbers its hints and explains with the tested idea's first source as the quote.
  - Prompts copy guide §3.6. Where the guide only says "question", the hint prompt reuses the grade step's `Question (<Level>, level n): <text>` line. Hints "never point at a page" is enforced by the prompt only, as the guide gives no extra check for this step.
  - Ticket 10 (Side questions): a Side question about an open Question should come back as a Hint marked `isHint` in the Side question list, not added to the Question's `hints`, so it doesn't use up the three or cap the Verdict. The guide doesn't say otherwise.
  - Checked by running the app (`--fake-claude`): three Hints take the button from "Hint (3 left)" to a disabled "Hint (0 left)" with the tooltip "No hints left: answer, or say you don't know"; a long Answer after them shows "Correct (with a hint, so it counts as partial)" on a yellow card and a 🟡 in the side panel; "I don't know" shows "— I don't know —", "Gave up", the explanation and the quote link, and a ❌ in the panel. The busy states "⏳ Thinking of a hint…" and "⏳ Explaining…" are covered by the API tests, not seen in the browser (fake Claude answers too fast).
