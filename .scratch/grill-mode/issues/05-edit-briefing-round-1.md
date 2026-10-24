# 05: Edit the Briefing, then Round 1

**What to build:** The learner rewords, adds and removes Key ideas on the Briefing, then presses "Start Round 1 →". Added ideas get their sources looked up; any the Documents don't cover are flagged "not in documents" and Grill stays at the Briefing until the learner keeps (Start again) or removes them. Otherwise Grill moves to `active` and Round 1 appears: up to five Warm-up Questions, one Key idea each. Introduces the pure Grill rules and the Round screen with the Key ideas panel. Spec: `.scratch/grill-mode/spec.md` (slice 3); rules per guidance/01-PRODUCT.md §1.3 Grill rules, prompts per 03-CLAUDE-INTEGRATION.md §3.6 (findSources, buildRound), UI per 04-UI.md (BriefingScreen editable, RoundScreen, QuestionCard open state).

**Blocked by:** 04 (Briefing)

**Status:** ready-for-agent

- [ ] Editable Briefing cards save on blur or remove (blank titles dropped); the last idea can't be removed; "＋ Add idea" works
- [ ] Key ideas are editable only while no Mode is past its Briefing; the server rejects later edits with a rule error (409)
- [ ] Added ideas trigger findSources on Start; an idea with no sources is flagged "Not found in the documents…" and Grill stays at the Briefing; Start again continues with it kept
- [ ] Grill rules (pure, table-driven tests): every idea starts unseen at Level 1; normal-round pick order missed → partial → unseen, Briefing order within each, max 5, one idea per Question; illegal events throw a rule error
- [ ] The round is planned (dry run) before the Claude call; buildRound prompt matches the guide; reply numbers must be exactly the slots
- [ ] Round 1 shows ≤5 Questions, each "Qn <Level tag> text" with its idea, no sources or Level names in the text; open Questions show the answer box, "Hint", "I don't know" and "Submit" (Hint and I don't know may be inert until ticket 07)
- [ ] Right panel lists Key ideas with Status icon and Level bar and the understood count, and collapses via "💡 Key ideas u/n"
- [ ] API-seam test: create → edit Briefing (including an unsupported added idea) → accept → Round 1
