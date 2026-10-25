# 10: Side questions and glossary editing

**What to build:** Below the Round, the learner can Ask Claude about the Documents at any time without changing progress; if the answer would give away an open Question, Claude replies with a Hint for it instead, marked as a Hint. The Key ideas panel's Session glossary can be edited and terms deleted. Spec: `.scratch/grill-mode/spec.md` (slice 8); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (sideQuestion), UI per 04-UI.md (SideQuestions, GlossaryList).

**Blocked by:** 05 (Edit the Briefing, then Round 1)

**Status:** ready-for-agent

- [x] Ask box: Enter sends unless Shift, IME composing or busy; "Ask" sends `sideQuestion`; the box clears only on success; "⏳ Asking Claude…" while busy
- [x] The prompt lists the Questions still open and the give-away rule; replies carry `isHint`; Hints show "(A hint, since it's about an open question)"
- [x] Answers list newest first with their location link opening the source viewer; Statuses never change (API-seam assertion)
- [x] New glossary terms from any step are merged; glossary shows "No terms yet…" when empty; "✎" edits (term + definition, Save disabled if blank) and "🗑" deletes without confirm; the Session glossary file is re-rendered
- [x] API-seam tests: a Side question while a Question is open sends the open list; glossary edit and delete persist

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **sideQuestion step**:
    - Its context is `{question, openQuestions: {questionId, question}[]}`, and the reply is `{answer, location?, isHint}` (+G). There is no hard or soft check beyond the schema.
    - The open Questions are every Question not yet closed, across all Rounds.
    - When none is open, the prompt lists `- (none)` under "Questions the learner still has to answer:". The guide gives no wording for an empty list, and keeping the two guide lines after it is simpler than dropping them.
    - The learner's question is trimmed and stored as typed, line breaks included, as `grade` does with Answers.
    - `sideQuestion` is refused before Grill starts ("Grill hasn't started yet.") and when blank ("Write a question first."), with no Claude call. It is allowed at the Briefing stage, though only the Round screen offers it.
    - Side questions are stored oldest first; the panel and the Summary each choose their own order.
  - **Glossary edits** (shared commands, no Claude call, so no busy state):
    - `term` must name a term exactly as the glossary holds it, else "There is no “X” in the glossary.".
    - The new term and definition are trimmed, and a blank one is refused ("Give the term and its definition.").
    - A new term that matches another term case-insensitively (the merge's rule) is refused with "“X” is already in the glossary.". A term may change only its case.
    - An edited term keeps its place and its source location.
  - **UI**:
    - The editable glossary is the Round screen's right panel only; the Briefing and Summary stay read-only.
    - The edit form stays open until the server takes the edit, so a refused one loses nothing (the Ask box works the same way).
    - Enter is swallowed while Claude is busy rather than adding a line.
  - **Left to later tickets**: "🧹 Clear" and "🗜 Compact" (ticket 20), and "Say that again, simpler" on answers (ticket 11). `simpler` is already in the stored shape.
  - **Checked by running the app** (`--fake-claude`): with Round 1 open, asking by Enter cleared the box and showed fake Claude's answer as "(A hint, since it's about an open question) …". The ✎ form showed Term, Definition, Cancel and Save. This also caught the `<hr>` above "Ask Claude" collapsing in the flex column, which is now fixed.
