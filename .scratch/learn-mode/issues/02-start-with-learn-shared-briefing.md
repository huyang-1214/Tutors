# 02: Start with Learn and the shared Briefing

**What to build:** Learn becomes a second Mode. A learner can create a Session from a Learn home (Learn writes the Briefing in its own Claude conversation, with `/teach `) or bring a Grill Session into Learn. Whichever Mode comes second opens at the saved Briefing with no Claude call. Key ideas lock once either Mode passes its Briefing. The Learn Briefing has "Start learning →" (it moves Learn to active; Lessons arrive in 03) and "Say that again, simpler". Every Grill-only assumption listed under "Gaps in the current code" in the spec is fixed here. Spec: `.scratch/learn-mode/spec.md` (slice 18; Gaps, Modes, Learn rules: Start/Accept, Deviations: Learn Briefing Simplify, Busy and errors); UI per guidance/04-UI.md (Routing, AppNavigator, SessionTopBar, HomePage, BriefingScreen, StartOverDialog).

**Blocked by:** 01 (Spike: `/teach`)

**Status:** ready-for-agent

- [x] `shared/modes.ts`: `modeOfCommand`, `isBriefingEditable(grill, learn)`, cancel rules; `app.ts` dispatch, `service.ts` error keeping and cancellation use it
- [x] Learn progress schema and `learn/learn.json` in the store (`readLearn`, `writeLearn`); `SessionView.learn`; damaged-folder and Restore checks include it; `copyIn` drops Learn's conversation id
- [x] Learn tutor with `brief` and `findSources` (`/teach ` on Learn's first call; fresh-conversation context after the command), sharing the prompt-line helpers with Grill's tutor
- [x] `learnStart`: no-op if Learn exists; no call if a Briefing exists; else briefs ("Reading documents…"). Grill's `start` reuses an existing Briefing the same way (no call, no conversation id)
- [x] `updateBriefing` needs only a written Briefing and locks when either Mode is past its Briefing; the locked text names the other Mode
- [x] `learnAcceptBriefing {ideaId?}`: looks up added ideas (shared with Grill's accept), holds at the Briefing when one isn't found, else sets Learn active
- [x] `learnSimplify {target: briefing}` in Learn's conversation, or a one-off conversation (id not stored, transcript deleted) when Learn has none; stores the shared `simplerSummary`; both Briefings show it once written
- [x] `POST /api/sessions` runs the `startWith` Mode's start; the test harness's `postSession` takes `startWith`
- [x] Web: `/learn`, `/learn?copyFrom=`, `/sessions/<id>/learn` routes; left-bar "📘 Learn" with remembered Session per Mode; Mode switch in `SessionTopBar`; "← Learn" back button; Learn home hero text and `startWith=learn`; LearnPage sends `learnStart` once and shows the Briefing
- [x] Home: list item `learnStage`, `lessonsDoneCount`, `modes` from both Modes; each home lists its Mode's Sessions with its own stage chip and "▶ Continue"; progress text joins both Modes; "Or learn a session you began in Grill" / "Or grill a session you began in Learn" pickers
- [x] Start over dialog: Grill's Kept line gets ", and everything in Learn" back; error banners show only their Mode's (and shared) errors; busy shows on both
- [x] API-seam tests: Learn first then Grill (no second brief), Grill first then Learn, ideas locking from either side, the one-off Simplify, Learn conversation id dropped on restore from elsewhere; jsdom tests for the home lists' Learn rows

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Server structure**:
    - `shared/modes.ts` has:
      - `modeOfCommand` (`"shared" | "grill" | "learn"`, by schema);
      - `startCommandOf(mode)`;
      - `modeLockingIdeas(grill, learn)`, which returns the Mode past its Briefing, or null;
      - `isBriefingEditable`;
      - `commandsCancelledBy`.
      **Ticket 10 adds the `learnStartOver` line to `commandsCancelledBy`.**
    - The steps both Modes take the same way (brief, findSources, simplify, compact) moved from `tutor.ts` into `server/claude/modeSteps.ts`, as `createModeSteps(runner, { mode, instructions, newConversationCommand? })`. `GrillTutor` is `ModeSteps &` its own steps. `LearnTutor` (`server/claude/learnTutor.ts`) is just `ModeSteps` for now, with `newConversationCommand: "/teach "`. Ticket 03 adds the lesson steps to it.
    - The prompt-line helpers are exported from `server/claude/promptLines.ts`: `freshContext`, `directionsLine`, `documentLine`, `ideaLine`, `oneLine`, `glossaryLine`, `ideaOf`.
    - `server/sessions/briefing.ts` has `writeBriefing` (busy "Reading documents…") and `lookUpAddedIdeas` (busy "Looking for your ideas in the documents…"). Both Modes' accept commands use them. The caller saves its own conversation id.
  - **`/teach `**:
    - `StepCall.newConversationCommand` is prepended only when the call has no conversation id, before the fresh-conversation context. That context goes after it, following "\n\n", as for `/wait-what`.
    - The retry resumes, so it never resends `/teach `.
    - Simplify never gets the command, because its prompt must start with `/wait-what`.
  - **Learn progress** (`learn/learn.json`) is `{ stage, sdkSessionId?, sideQuestions }` and has no `lessons` yet. **Ticket 03 adds `lessons` with an empty default.** The store's `readRecords` checks it, so a damaged file lists the folder as damaged and blocks restoring it from elsewhere. `copyIn` drops its `sdkSessionId`.
  - **Home list item**:
    - `learnStage` is present once Learn has progress.
    - `lessonsDoneCount` is hard-coded to 0 in `store.listFolder`. **Ticket 05 computes it** with `isLessonDone`.
    - `modes` lists the Modes with progress, in `grill, learn` order. Before any, it falls back to `[startedWith]`, as it did before.
  - **Commands**:
    - `learnStart`: no-op once Learn exists.
    - `learnAcceptBriefing`:
      - It only sets Learn active for now. **Ticket 03 writes the first Lesson after it**, with Retry redirected to `openLesson`.
      - Refusals, in my wording: "The Briefing isn't written yet." (Learn null), "Learn has already gone past its Briefing." and "There is no key idea iN.". They mirror Grill's `acceptBriefing`.
    - `learnSimplify`:
      - It is refused before Learn starts ("Learn hasn't started yet."). Simplifying again replaces the simpler text, as in Grill.
      - In a one-off conversation the returned id is never stored, and its transcript is deleted right after the reply.
      - The `sideAnswer` target and its "There is no such Side question." refusal are in place for ticket 07.
  - **Grill changes**:
    - `start` writes Grill at the Briefing with no Claude call and no conversation id when `session.briefing` exists.
    - `acceptBriefing` now saves `grill.json` after the lookup only when the conversation id changed. Before, it saved whenever there was something to look up, which wrote the same content.
    - The locked message names the Mode: "The key ideas are locked: Learn has gone past its Briefing." (or Grill).
  - **Web**:
    - **Router**: `Route` carries `mode`; a Learn Session route also carries `ideaId` from `?idea=`. The helpers are `homePath(mode)`, `sessionPagePath(id, mode = "grill", ideaId?)` and `copyPagePath(id, mode = "grill")`. `useSession(sessionId, mode)` remembers the Session under that Mode for the left-bar buttons.
    - **`SessionTopBar`** takes `mode` and a `startOver` slot. The order is: screen buttons (children), Mode switch, Start over, Copy, model, theme. The Mode switch reuses the left bar's tooltips. "⧉ Copy as new session" opens the current Mode's home.
    - **`ErrorBanner`** takes `mode`. `isErrorOf(mode, error)` in the same file says whether a page shows an error. Grill's and Learn's pages use it for their "Claude couldn't read the documents" state too, so a failed Learn brief doesn't block Grill's auto-start.
    - **`SimplerText`** takes the whole `command` (`simplify` or `learnSimplify`), not a target.
    - **`BriefingScreen`** takes `mode` and `firstIdeaId`. While locked it shows the cards read-only (MathText), with no remove and no "＋ Add idea". The Learn Briefing has no Start over until ticket 10.
    - `LearnPage` mirrors `SessionPage`, which now exports `CentredState({mode})` for both.
    - `LearnScreen` is a **placeholder** (top bar, the Key ideas, "Lessons arrive in a coming build of Learn."). **Ticket 03 replaces it.**
    - Home: `HomeLists` takes `mode` and `copying`, and the picker hides in copy mode. The chip is Finished when this Mode has finished, Reading while the Documents are read, else In progress. "▶ Continue" lists the Sessions not finished in this Mode. Progress text is Learn's part, then Grill's, joined by " · ". Grill's part shows when `modes` has Grill. `RestoreSessionDialog` takes `mode` and opens the restored Session in it.
  - **Tests**:
    - `server/api/learnStart.test.ts` has 14 new API-seam tests.
    - New jsdom tests are in `HomeLists.test.tsx` (the Learn home and both pickers) and `SessionTopBar.test.tsx` (Mode switch, Learn's back button and Copy).
    - Fixtures across the web tests gained `learn: null`, `lessonsDoneCount: 0` and `mode="grill"`. The busy-rule lists gained "📘 Learn", a button that sends no command.
  - **Checked by running the app** (`--dev --fake-claude`, with `SESSIONS_DIR`, `CACHE_DIR` and `CLAUDE_CONFIG_DIR` in a scratch folder), in a browser:
    1. On the Learn home: create a Session, which goes to the Learn Briefing.
    2. Simplify on the Learn Briefing.
    3. Switch Modes: Grill opens at the same Briefing with the shared simpler summary and makes no new brief.
    4. Start learning; Grill's Briefing then shows the 🔒 locked text and read-only ideas.
    5. The Grill home shows "Learn 0/5 lessons · Grill: Briefing".
    6. The left-bar "📘 Learn" returns to the remembered Learn Session.
    The only console error is the existing missing `favicon.ico`. The new CSS (`.other-mode-picker`) wasn't seen, because the picker needs a Session begun only in Grill.
