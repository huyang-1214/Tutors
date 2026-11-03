# Code review of 293494f...HEAD, 2026-11-03

Commits: cefc128 (Redo quiz), d9c68fc (folded Page sets), c80b838 (Sessions are made on Home; the Learn and Grill pages pick what to study).

Two axes, run separately by parallel sub-agents. Standards sources: `CLAUDE.md`, `docs/agents/*.md`, `GLOSSARY.md`, `docs/adr/0001-0009`, `guidance/01-05` + `README.md` (no CONTRIBUTING or CODING_STANDARDS file), plus the Fowler smell baseline. Specs: c80b838 → `.scratch/home-creates-sessions/spec.md` + `issues/01-home-creates-sessions-modes-pick.md`; cefc128 and d9c68fc → the user's own words (no spec file).

## Standards

**Hard violations**
- S1. `codes/web/src/screens/HomePage.tsx` (ContinueList) and `codes/web/src/components/ModeLists.tsx`: icons are typed into JSX (`▶ <strong>{item.title}</strong>`, `⚠ <strong>{folder}</strong>`). `guidance/04-UI.md` preamble: every label, "emoji included", "comes from `shared/strings` through `useStrings()` (never inlined)". Carried over from the old WelcomePage/HomeLists, so not new, but now it is in new files. Low stakes.

No other documented rule is broken: every new string has a Chinese counterpart, routes and keys match §4.1, the Start buttons and Redo quiz follow §4.5, and the router keeps the old copy paths.

**Judgement calls**
- S2. Possible Duplicated Code: `const modes: readonly Mode[] = ["learn", "grill"];` is now in `AppNavigator.tsx`, `NewSessionForm.tsx` and `HomePage.tsx`. One shared constant would do.
- S3. Possible Duplicated Code: in `codes/web/src/screens/ModePage.tsx`, the `loads`/`reload` state and the `fetchHomeData().then(...)` effect with its `current` guard are copied line for line from `HomePage.tsx`. A small `useHomeData()` hook could serve both.
- S4. Possible Duplicated Code: "in progress in a Mode" is worked out in two places. `HomePage.tsx` uses `item.modes.includes(mode) && !isFinishedIn(mode, item)`, and `ModeLists.tsx` uses `started = ...modes.includes(mode)` then `!isFinishedIn(mode, item)`. An `isInProgressIn(mode, item)` in `sessionProgress.ts` would stop the Continue list and the "In progress" group from drifting apart.
- S5. Possible Mysterious Name, and a gap in the domain docs:
  - `ModePage.tsx` still names its data `home: HomeData` and wraps it in `<div className="home">`.
  - `shell.backHome`, `backToHome` and `grill.backToGrillHome` ("← Back to Grill home") now go to `modePagePath`.
  - The docs name this screen three ways: "Learn and Grill pages" (01-PRODUCT), "ModePage" (04-UI §4.5), and "Back to <Mode> home" (04-UI §4.4/§4.5).
  - Neither "Home" nor "Mode page" is in GLOSSARY.md. `docs/agents/domain.md` treats a missing term as a gap for `/domain-modeling`.
  - The ticket chose "Left as is".
- S6. Tracker hygiene: `.scratch/home-creates-sessions/issues/01-home-creates-sessions-modes-pick.md` has every box ticked and a "Done" comment, but still says `**Status:** ready-for-agent`. Per `triage-labels.md`, that status offers the ticket to an AFK agent. The Redo quiz and folded Page set commits have no ticket, which `issue-tracker.md` does not strictly require.
- S7. Possible Speculative Generality: in `ModeLists.tsx`, `onChanged = () => {}` is optional only so tests can leave it out. The only real caller, ModePage, always passes it.

The doc edits do not contradict the ADRs, the glossary's "avoid" terms, or the code.

## Spec

d9c68fc (folded Page sets) meets the request ("no need to list all the pages in that set"). Pages added from Browse/Add, or saved from the dialog, start folded behind one summary line with "▸ Show pages" / "▾ Hide pages". A Copy's kept web Documents stay listed. No findings.

**Missing or partial**
- P1 [c80b838] The spec's Modules list says "Strings in English and Chinese (`shared/strings/home.ts`, `shell.ts`)", but `shell.ts` is unchanged. These labels still say "home" and now lead to the Mode page:
  - `backHomeTitle` "Back to <Mode> home"
  - `backToHome` "← Back to <Mode> home"
  - `grill.ts` `backToGrillHome` "← Back to Grill home"

  The ticket chose "Left as is". In Chinese, "返回考问首页" uses 首页, the same word as the "🏠 首页" (Home) button, but the link does not go to Home. `guidance/04-UI.md` lines 101 and 120 repeat the old label. Same root as S5.

**Not asked for**
- P2 [c80b838] Pressing Enter in a form field no longer starts a Session. The spec says only "both Start buttons disabled under the same rules as 'Start →'" and never says to drop Enter. This was the ticket's own choice, and `NewSessionForm.test.tsx:95` tests it. It is a user-visible regression, so it needs the user's sign-off.
- P3 [cefc128] The user asked only for a button "on the top of the lesson page" that redoes all the quizzes. The bar also shows a running score ("Quiz: n of m right"), smooth-scrolls down to the Quiz (`LessonView.tsx`), and only appears once at least one question has been checked. All of these are extras.

**Looks wrong**
- P4 [cefc128] After "↺ Redo quiz", the questions look blank, but the score bar and "✓ Lesson done" still show the old saved answers. `answered` and `right` (`LessonView.tsx:42-43`) come from `lesson.quiz[].chosenIndexes`, which Redo doesn't clear. So a learner can see "Quiz: 10 of 10 right" above an empty quiz, and the score mixes old and new answers until every question is checked again. This is deliberate ("progress never goes back"), but the score beside the button the user asked for is misleading.
- P5 [cefc128] The user said "so that I can redo the quiz in each lesson". `quizLocked = busy || learn.stage !== "active"` (`LessonView.tsx:33`), so once Learn is Finished the button shows but is disabled, and no Lesson's quiz can be redone. The per-question Redo already works this way, so this is consistent, but it limits what the user asked for.
- P6 [c80b838] Docs: `04-UI.md` (ModePage) says "a Session still being read has only the Mode it was started with in `modes`". The server (`store.ts:381-382`) falls back to both Modes when `startedWith` is missing, as on older Sessions (`shared/schemas.ts:692`: "(both if unknown)"). Such a Session shows as In progress on both pages. This is a small edge case beyond the spec's "In progress in the Mode it was started with".

Otherwise c80b838 matches Q1–Q5 and the defaults:
- routes, including the old `/learn?copyFrom=` and `/grill?copyFrom=` paths
- the folder bar on all three pages, hidden while copying
- both Start buttons sending `startWith`
- the three groups, Restore beside the h1, damaged folders and the empty state
- copy → `/?copyFrom=`
- strings in English and Chinese, and the 01/04 guidance edits

The ticket's own choices also fit the spec: Finished rows show only the title, progress shows both Modes, Continue stays under the form while copying, and Summary's "＋ New session" goes to Home.

---

**Summary:** Standards has 7 findings (1 hard, 6 judgement calls). The worst is S1, inlined icons in JSX against 04-UI's "never inlined" rule, low stakes. Spec has 6 findings. The worst is P4: after Redo quiz, the score and "Lesson done" still show the old answers above a blank quiz.
