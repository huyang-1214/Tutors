# 02: Start with Learn and the shared Briefing

**What to build:** Learn becomes a second Mode. A learner can create a Session from a Learn home (Learn writes the Briefing in its own Claude conversation, with `/teach `) or bring a Grill Session into Learn. Whichever Mode comes second opens at the saved Briefing with no Claude call. Key ideas lock once either Mode passes its Briefing. The Learn Briefing has "Start learning →" (it moves Learn to active; Lessons arrive in 03) and "Say that again, simpler". Every Grill-only assumption listed under "Gaps in the current code" in the spec is fixed here. Spec: `.scratch/learn-mode/spec.md` (slice 18; Gaps, Modes, Learn rules: Start/Accept, Deviations: Learn Briefing Simplify, Busy and errors); UI per guidance/04-UI.md (Routing, AppNavigator, SessionTopBar, HomePage, BriefingScreen, StartOverDialog).

**Blocked by:** 01 (Spike: `/teach`)

**Status:** ready-for-agent

- [ ] `shared/modes.ts`: `modeOfCommand`, `isBriefingEditable(grill, learn)`, cancel rules; `app.ts` dispatch, `service.ts` error keeping and cancellation use it
- [ ] Learn progress schema and `learn/learn.json` in the store (`readLearn`, `writeLearn`); `SessionView.learn`; damaged-folder and Restore checks include it; `copyIn` drops Learn's conversation id
- [ ] Learn tutor with `brief` and `findSources` (`/teach ` on Learn's first call; fresh-conversation context after the command), sharing the prompt-line helpers with Grill's tutor
- [ ] `learnStart`: no-op if Learn exists; no call if a Briefing exists; else briefs ("Reading documents…"). Grill's `start` reuses an existing Briefing the same way (no call, no conversation id)
- [ ] `updateBriefing` needs only a written Briefing and locks when either Mode is past its Briefing; the locked text names the other Mode
- [ ] `learnAcceptBriefing {ideaId?}`: looks up added ideas (shared with Grill's accept), holds at the Briefing when one isn't found, else sets Learn active
- [ ] `learnSimplify {target: briefing}` in Learn's conversation, or a one-off conversation (id not stored, transcript deleted) when Learn has none; stores the shared `simplerSummary`; both Briefings show it once written
- [ ] `POST /api/sessions` runs the `startWith` Mode's start; the test harness's `postSession` takes `startWith`
- [ ] Web: `/learn`, `/learn?copyFrom=`, `/sessions/<id>/learn` routes; left-bar "📘 Learn" with remembered Session per Mode; Mode switch in `SessionTopBar`; "← Learn" back button; Learn home hero text and `startWith=learn`; LearnPage sends `learnStart` once and shows the Briefing
- [ ] Home: list item `learnStage`, `lessonsDoneCount`, `modes` from both Modes; each home lists its Mode's Sessions with its own stage chip and "▶ Continue"; progress text joins both Modes; "Or learn a session you began in Grill" / "Or grill a session you began in Learn" pickers
- [ ] Start over dialog: Grill's Kept line gets ", and everything in Learn" back; error banners show only their Mode's (and shared) errors; busy shows on both
- [ ] API-seam tests: Learn first then Grill (no second brief), Grill first then Learn, ideas locking from either side, the one-off Simplify, Learn conversation id dropped on restore from elsewhere; jsdom tests for the home lists' Learn rows
