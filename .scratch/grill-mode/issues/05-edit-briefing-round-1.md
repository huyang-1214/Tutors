# 05: Edit the Briefing, then Round 1

**What to build:** The learner rewords, adds and removes Key ideas on the Briefing, then presses "Start Round 1 →". Added ideas get their sources looked up; any the Documents don't cover are flagged "not in documents" and Grill stays at the Briefing until the learner keeps (Start again) or removes them. Otherwise Grill moves to `active` and Round 1 appears: up to five Warm-up Questions, one Key idea each. Introduces the pure Grill rules and the Round screen with the Key ideas panel. Spec: `.scratch/grill-mode/spec.md` (slice 3); rules per guidance/01-PRODUCT.md §1.3 Grill rules, prompts per 03-CLAUDE-INTEGRATION.md §3.6 (findSources, buildRound), UI per 04-UI.md (BriefingScreen editable, RoundScreen, QuestionCard open state).

**Blocked by:** 04 (Briefing)

**Status:** ready-for-agent

- [x] Editable Briefing cards save on blur or remove (blank titles dropped); the last idea can't be removed; "＋ Add idea" works
- [x] Key ideas are editable only while no Mode is past its Briefing; the server rejects later edits with a rule error (409)
- [x] Added ideas trigger findSources on Start; an idea with no sources is flagged "Not found in the documents…" and Grill stays at the Briefing; Start again continues with it kept
- [x] Grill rules (pure, table-driven tests): every idea starts unseen at Level 1; normal-round pick order missed → partial → unseen, Briefing order within each, max 5, one idea per Question; illegal events throw a rule error
- [x] The round is planned (dry run) before the Claude call; buildRound prompt matches the guide; reply numbers must be exactly the slots
- [x] Round 1 shows ≤5 Questions, each "Qn <Level tag> text" with its idea, no sources or Level names in the text; open Questions show the answer box, "Hint", "I don't know" and "Submit" (Hint and I don't know may be inert until ticket 07)
- [x] Right panel lists Key ideas with Status icon and Level bar and the understood count, and collapses via "💡 Key ideas u/n"
- [x] API-seam test: create → edit Briefing (including an unsupported added idea) → accept → Round 1

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - Grill rules are in `server/grill/rules.ts`: `planNextRound(progress, ideas)` and `applyGrillEvent(progress, ideas, event)`, with one event so far, `roundBuilt {questions}`. The event re-plans the Round itself, so it carries only Claude's texts. At the Briefing every idea is unseen at Level 1 whatever `ideaProgress` holds; `ideaProgress` is filled when Round 1 starts. Stage `final` throws "Final rounds aren't planned yet." until ticket 09; no idea left for a normal Round throws "Every key idea is understood."
  - Rule errors (`RuleError` → `GrillRuleError`, `SessionRuleError`) are no longer stored as `view.error`: the service rethrows them (409), and the view keeps its previous error. Ticket 07's fourth-Hint 409 comes for free.
  - Commands are split into `sharedCommandSchema` and `grillCommandSchema`; `app.ts` routes by parsing against the shared one. Shared handlers are in `server/sessions/sharedCommands.ts`.
  - `acceptBriefing` checks the stage itself (not via the rules), so ticket 08's `nextRound` must refuse stage `briefing` on its own.
  - Not enforced in code: Question text free of sources and Level names. It rests on the Grill instructions, as the guide has it.
  - An added idea is looked up when it has no sources and no `notInDocuments` flag. Rewording an added idea clears both, so it is looked up again. New ids continue from the highest id still held, so an id removed earlier at the Briefing can be given out again (no progress exists yet, so nothing points at it).
  - The step caller still has no fresh-conversation prefix: Grill progress always holds a conversation id by the time `findSources` or `buildRound` runs.
  - The "Asked before…" instruction line is always in the buildRound prompt (as the guide's table lists it); ticket 08 adds the per-idea history lines under each slot.
  - Fake Claude doesn't find an added idea whose title contains "nowhere", so the "not in documents" path can be clicked through. Its sources cite `placeholder.pdf`, which isn't a Document of the Session.
  - BriefingScreen buttons ("remove", "＋ Add idea", "Start Round 1 →") keep focus on mouse down and leave the field on click: leaving an input turns it back into text and shifts the page, so a plain click could miss its button (seen in the browser). A save that fails (`send` returns null) is sent again on the next change.
  - `BriefingScreen.test.tsx` is a jsdom component suite beyond the spec's agreed list (form + dialogs); the guide's §5.2 names EditableMathText among jsdom tests. Keep it or drop it as the user decides.
  - QuestionCard renders only the open state, with Hint, I don't know and Submit disabled; tickets 06/07 add the running and closed states.
  - Checked by running the app (`--dev --fake-claude`): edit, remove and add ideas → Start → added idea flagged → Start again → Round 1 with four Warm-up Questions, the Key ideas panel and its collapse.
