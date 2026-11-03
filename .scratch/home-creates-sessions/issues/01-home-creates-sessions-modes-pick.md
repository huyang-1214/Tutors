# 01: Home creates Sessions; the Learn and Grill pages pick what to study

**What to build:** Home gets the Sessions folder bar, the new-Session form ending with two Start buttons ("📘 Start with Learn" / "🔥 Start with Grill") and the Continue list; the Learn and Grill pages lose the form and list every Session in the open Sessions folder as In progress / Not started / Finished in that Mode, with Continue or Start, copy, delete and Restore. Spec: `.scratch/home-creates-sessions/spec.md` (Q1-Q5 and the defaults).

**Blocked by:** none

**Status:** resolved

- [x] Home (`/`): folder bar, hero and subtitle, NewSessionForm with two Start buttons, Continue list or How it works; Mode cards and the separate "Save pages from a link" link gone; `/?copyFrom=<id>` is Copy as new session (folder bar hidden)
- [x] NewSessionForm: no Mode prop; each Start button sends its Mode as `startWith` and opens the Session in it; disabled under today's rules
- [x] Learn and Grill pages (`/learn`, `/grill`): folder bar, heading, the three groups with their buttons, copy → Home's copy, delete, Restore, damaged folders, the empty state with "＋ New session"; the other-Mode picker gone
- [x] Router: old `/learn?copyFrom=` and `/grill?copyFrom=` open Home copying; Mode buttons and removed-Session behaviour unchanged
- [x] Strings in English and Chinese
- [x] Docs: `guidance/01-PRODUCT.md`, `guidance/04-UI.md`
- [x] Tests as in the spec's Testing Decisions

## Comments

- 2026-11-01: Done (on `master`, uncommitted, on top of the Redo quiz and folded Page set changes). Notes:
  - **Files**: `WelcomePage.tsx` became `screens/HomePage.tsx` (Home), the old per-Mode `HomePage.tsx` became `screens/ModePage.tsx`, and `HomeLists.tsx` became `components/ModeLists.tsx` (the three groups); their tests moved with them (`HomePage.test.tsx`, `ModePage.test.tsx`, `ModeLists.test.tsx`).
  - **Router**: routes are `home` (`/`, `copyFrom?`), `modePage` (`/learn`, `/grill`), `session`, `settings`. `welcomePath` → `homePath` (`"/"`), the old `homePath(mode)` → `modePagePath(mode)`, `copyPagePath(id)` has no Mode and gives `/?copyFrom=<id>`. The old `/learn?copyFrom=` and `/grill?copyFrom=` are read as Home copying (the URL isn't rewritten); `copyFrom` on any other unknown path is ignored. Mode buttons and the removed-Session redirect go to the Mode page as before.
  - **Form**: no `mode` prop; "📘 Start with Learn" / "🔥 Start with Grill" (`form.startWith`), both disabled by today's `canStart`. Where the ticket was silent: they are `type="button"`, so **Enter in a field no longer starts the Session** (it used to submit "Start →"); with two Starts there is no Mode to pick by default. Footer wraps when narrow; the two buttons sit together at the right.
  - **Mode page**: Restore sits beside the h1 (the Mode's name), owned by `ModePage`; the h1 line is the old Mode card's (`home.modeLines`). Each group shows only when it has Sessions, in the server's order. Each row is one link button then " · progress · date · ⧉ copy · 🗑 delete": "▶ Continue **title**", "📘 Start learning **title**" / "🔥 Start grilling **title**", or (Finished) "**title**", all opening it in this Mode. Progress is both Modes' (`progressText`), so a Not started row shows how far the other Mode got. The stage chips went (the groups say it). Damaged folders follow the groups; with no Sessions, "＋ New session" → Home always, "No sessions yet." only when there are no damaged folders either (as before).
  - **Home**: the Continue list / How it works stays under the form while copying too (the folder bar is hidden, as before).
  - **Also changed**: the Grill Summary's "＋ New session" now goes to Home (was the Grill home, which no longer has a form); "⧉ Copy as new session" there and on the top bar go to `/?copyFrom=`.
  - **Left as is**: "← Back to Grill home" / "Back to Learn home" labels (they still lead to the Mode page). `SavePagesDialog`'s stand-alone use (no `onSaved`: "No session is made.", stays open on the saved message, "📂 Open folder") is no longer opened by the app but is kept and still tested; it could go in a follow-up.
  - **Strings**: `heroSubtitles` → `heroSubtitle`; `welcome` → `homeLists` (Continue / How it works only); `modeLines`; `lists` gains `notStarted`, `startIn`, `newSession` and loses `recentSessions`, `otherModePicker`, `startMode`, `reading`. English and Chinese.
  - **Tests**: router (Home copy, old copy paths, Mode buttons), form (both Starts disabled together, each sending its Mode and opening the Session in it, Enter starts nothing), Home (folder bar, form with two Starts, Continue / How it works below it, a Start creating and opening, folder switch reloading, copy, failures, Chinese), Mode lists (the three groups from a mix incl. reading and other-Mode-only, Start opening in this Mode, copy → Home, empty state, damaged folders, delete, Chinese), Mode page (heading, Restore beside it, reload after delete, failures, Chinese), Summary actions' destinations.
  - Docs: `guidance/01-PRODUCT.md` (creating, Home, Learn and Grill pages, Copy, Sessions folders), `guidance/04-UI.md` (§4.1 routes, HomePage, ModePage, NewSessionForm footer, SavePagesDialog, SessionsFolderBar, Summary, UX rules).
- 2026-11-03: Review follow-ups (`.scratch/home-creates-sessions/review.md`): the "Back to <Mode> home" labels now say "← Back to Grill" / "← Back to Learn" (tooltip "Back to <Mode>"; Chinese without 首页, which is Home's word), with their string keys renamed (`backToMode`, `backToModeTitle`, `backToModePage`, `grill.backToGrill`); "Home" and "Mode page" are in `GLOSSARY.md`. Enter starting nothing on the form was accepted by the learner.
