# 10: Side questions and glossary editing

**What to build:** Below the Round, the learner can Ask Claude about the Documents at any time without changing progress; if the answer would give away an open Question, Claude replies with a Hint for it instead, marked as a Hint. The Key ideas panel's Session glossary can be edited and terms deleted. Spec: `.scratch/grill-mode/spec.md` (slice 8); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (sideQuestion), UI per 04-UI.md (SideQuestions, GlossaryList).

**Blocked by:** 05 (Edit the Briefing, then Round 1)

**Status:** ready-for-agent

- [ ] Ask box: Enter sends unless Shift, IME composing or busy; "Ask" sends `sideQuestion`; the box clears only on success; "⏳ Asking Claude…" while busy
- [ ] The prompt lists the Questions still open and the give-away rule; replies carry `isHint`; Hints show "(A hint, since it's about an open question)"
- [ ] Answers list newest first with their location link opening the source viewer; Statuses never change (API-seam assertion)
- [ ] New glossary terms from any step are merged; glossary shows "No terms yet…" when empty; "✎" edits (term + definition, Save disabled if blank) and "🗑" deletes without confirm; the Session glossary file is re-rendered
- [ ] API-seam tests: a Side question while a Question is open sends the open list; glossary edit and delete persist
