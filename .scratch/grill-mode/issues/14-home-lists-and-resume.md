# 14: Home lists and resume

**What to build:** The Grill home lists "▶ Continue <title>" for Sessions in progress and "Recent sessions" with date, stage chip and progress; damaged folders show their problem instead of breaking the page. Closing and reopening the app resumes every Session exactly where it was, including its Claude conversation. Spec: `.scratch/grill-mode/spec.md` (slice 12); list item per guidance/02-ARCHITECTURE.md §2.4, UI per 04-UI.md (HomePage).

**Blocked by:** 05 (Edit the Briefing, then Round 1)

**Status:** ready-for-agent

- [x] Sessions list endpoint returns Sessions, damaged folders, taken names and the Sessions folder; list items carry stage (`reading` before a Briefing), Round count, understood count and idea count (Learn counts omitted until the Learn spec)
- [x] Home shows hero, form, "▶ Continue" items and "Recent sessions" with "Reading" / "In progress" / "Finished" chips and progress text "Grill Round r · u/n understood" or "Grill: Briefing"; empty state "No sessions yet."
- [x] Damaged folders (missing or corrupt Session record) list as "⚠ folder damaged: <problem>"
- [x] Opening a Session resumes at its stage; the next Claude call resumes the stored Claude conversation
- [x] The router remembers the last Session visited in the Mode for the left-bar button and forgets it when a Session fails to load
- [x] API-seam test: play part of a Round, restart the app on the same folders, continue, and assert the resumed conversation id is used

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Store and API**:
    - `store.list()` returns `{ sessions, damagedFolders }`; `GET /api/sessions` returns `HomeData { sessions, damagedFolders, takenNames, sessionsRoot }` (ticket 21 adds `sessionsFolders`). Schemas: `sessionListItemSchema` (`SessionListItem`) and `damagedFolderSchema` (`{ folder, problem }`, my shape: the guide names the field only).
    - The list item is the guide's `{ id, title, createdAt, updatedAt, stage, roundCount, understoodCount, ideaCount, modes, removedAt? }` without `learnStatus` and `lessonsDoneCount`. I kept `modes`, since the Learn spec needs it and the guide's home filter uses it: `["grill"]` once Grill progress exists, else `[startedWith]`, else both. `id` is the folder name.
    - `stage` is Grill's stage, else `briefing` when the record has a Briefing, else `reading` (also while a gated `brief` runs). `understoodCount` counts `ideaProgress` entries that are understood, so it is 0 at the Briefing.
    - Sessions with `removedAt` are left out of `sessions`; their folder names stay in `takenNames`. **For ticket 18**: `listRemoved` can reuse `listFolder` (store.ts) and keep the items with `removedAt`.
    - Order (not in the guide; my reading): most recent `updatedAt` first, then newest `createdAt`; damaged folders by name. `updatedAt` changes only when `store.write` saves the record. Most Grill commands do, because they save the glossary. `writeSummary` and Simplify on feedback or a Side answer call only `writeGrill`, so they don't move a Session up the list. I left that as it is.
    - Damaged problems (my wording, shown after "⚠ **folder** damaged: "): "session.json is missing.", "session.json isn't JSON.", "session.json doesn't fit the Session's records (<path>: <zod message>).", the same two for "grill/grill.json", "session.json belongs to “X”, not to this folder." (the record's id isn't the folder's name, compared case-insensitively), "the folder name can't be a Session's name." (a folder failing the name format, such as `a+b`, which no route could open), and "its files can't be read (<code>)." One bad folder never fails the whole list. `GET /api/sessions/:id` on a damaged record still answers 500, as `sessions.test.ts` pins.
  - **Resume**: needed no server change. `sdkSessionId` is on `grill.json` after every call. `home.test.ts` plays two Answers, restarts the app on the same folders, checks the view and list, then answers again and checks that the grade request resumes `"scripted-conversation-1"`.
  - **UI**:
    - New `components/HomeLists.tsx` under `NewSessionForm` on `HomePage` (the "start first" layout). It shows only Sessions whose `modes` include `grill`. "▶ Continue **title** · progress" buttons appear for every stage but `finished`. The "Recent sessions" heading always shows. Rows are title (link-button) · YYYY-MM-DD of `updatedAt` in local time · chip · progress. Damaged rows come last in the same list, in red. "No sessions yet." shows when there are no Sessions and no damaged folders. Grill progress text for `active`/`final`/`finished` is "Grill Round r · u/n understood". Finished gets no "· finished" suffix: the guide gives that suffix to Learn only.
    - **For ticket 17** ("⧉ copy") and **ticket 18** ("🗑 delete", "↺ Restore" link next to the "Recent sessions" heading): add them to the row and heading in `HomeLists.tsx`. Its jsdom test (`HomeLists.test.tsx`) pins each row's full `textContent`, so update those literals. **For ticket 21**: SessionsFolderBar goes above the hero in `HomePage.tsx`.
    - `router.ts` now has `sessionPagePath(id)`, `rememberSession(mode, id)` (called by `useSession` after a successful load, with the record's id), `forgetSession(id)` (called on a failed load and on the SSE `removed` event, which covers ticket 18's "forget when removed") and `modeButtonPath(mode, route)`, which the left bar's "🔥 Grill" uses. My reading of guide 04 l.17: the button goes to the remembered Session only when you are in another Mode. With Grill the only Mode you are always in it, so for now the button always goes to `/`, and "▶ Continue" is how you get back to a Session. The Learn spec only needs to make `routeMode` return `"learn"` for its routes.
    - I added a jsdom test for `HomeLists` although the spec's agreed jsdom list doesn't name it. The app couldn't be run in a browser (see below), and the exact guide strings (chips, progress, Continue, damaged) needed a check.
  - **Not checked by running the app**: parallel implementers share the dev ports, so I didn't start `npm run dev:fake`. Only the API tests (`home.test.ts`) and the jsdom test (`HomeLists.test.tsx`) cover this ticket. The merger, or a later ticket, should click through the home once: the Continue buttons, the row links, a damaged folder and the left-bar button.
