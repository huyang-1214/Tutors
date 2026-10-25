# 17: Copy as new session

**What to build:** "⧉ Copy as new session" (from the home list, the Session top bar and the Finished screen) opens the new-Session form prefilled with the original's Directions, model and Documents, each keepable or droppable, more addable, and a suggested name "<original> copy", "<original> copy (2)"…; Start creates a new Session with fresh progress. Spec: `.scratch/grill-mode/spec.md` (slice 15); API per guidance/02-ARCHITECTURE.md §2.5 (copy-prefill, create with kept file names), UI per 04-UI.md (copy banner).

**Blocked by:** 14 (Home lists and resume)

**Status:** ready-for-agent

- [x] Copy prefill endpoint returns the original id, suggested name, Directions, model and Document names with hashes
- [x] Home in copy mode shows the "Copy as new session" heading and banner; no Sessions folder bar
- [x] Kept Documents are copied from the original Session (no re-upload), dropped ones left out, new drops added; conversions come from the cache
- [x] The new Session records where it was copied from; its Grill progress starts fresh; the original is untouched
- [x] API-seam test: copy keeping one Document, dropping one, adding one

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **API**:
    - `GET /api/sessions/:id/copy-prefill` → `CopyPrefill { copiedFrom, suggestedName, directions, model, files: [{name, sha256}] }` (`copyPrefillSchema` in `shared/schemas.ts`). 404 for an unknown Session.
    - `POST /api/sessions` takes `copiedFrom` (added to `newSessionFieldsSchema`) and repeated `keptFileNames` parts. Kept names without `copiedFrom` → 400 "Kept documents need the Session they were copied from." (my wording). An unknown original → 404.
    - `NewSession.copy?: { from, keptFileNames }` on `store.create`. The store reads the original record, finds each kept name in its `files` and reads the bytes from its folder (path checked to stay inside it). A name it lacks → 400 "<name> isn't a document of “<original title>”." (my wording). Kept bytes go first, then the dropped files, through `ingest.prepare` (ticket 12's note), so the batch checks apply to them too: the same content as a dropped file is rejected, a dropped file with a kept file's name becomes `name (2).ext`, and a converted type's text comes from the conversion cache (same sha256). Nothing is written to the original.
    - The record gets `copiedFrom: <original id>`. Progress is fresh: the copy is a new folder, so `start` writes a new Briefing in a new Claude conversation. Key ideas and the glossary aren't carried over; the guide copies only Directions, model and Documents.
  - **Name**: `suggestCopyName(original, takenNames)` in `shared/sessionName.ts` (shares the " (2)", " (3)"… loop with `suggestSessionName`). The guide's `<original>` is read as the **title shown** ("Rain basics copy" after a Rename), since that is the name the learner knows. Characters a folder name can't hold become spaces, and a long title is cut so " copy (2)" fits in 60. The banner names the **id** (`<id>` in guide 04 l.64).
  - **UI**:
    - `router.ts`: the home route carries `copyFrom` (read from `?copyFrom=`), `copyPagePath(id)` builds `/?copyFrom=<encoded id>`. `useRoute` now reads `location.search` too. `App.tsx` keys `HomePage` as `grill-${copyFrom ?? "new"}` (guide 04 l.18), so each copy starts a fresh form. **For the Learn spec**: `/learn?copyFrom=` needs only the Mode in the key.
    - `HomePage({ copyFrom })` loads the prefill and shows h1 "Copy as new session", the same subtitle, and no SessionsFolderBar (the copy goes beside its original). The home lists stay below. A failed prefill shows "Couldn't load “<id>” to copy: <error>" (my wording).
    - `NewSessionForm` takes `prefill?`: the banner "⧉ Copying **<id>**. The original session is untouched; change anything before Start." above the drop box. It fills the name (not following the first-file suggestion), Directions and model, and lists the kept Documents like drops (`file: null`, sha256 from the prefill). They can be removed, are checked against the cache as the form opens ("✓ already converted"), count in the creating message as reused, and take part in the same-content check ("rain.md has the same content as notes.md, so it was left out."). Start sends kept ones as `keptFileNames` and the rest as `files`, plus `copiedFrom`.
    - "⧉ copy" ends each Recent sessions row (`HomeLists.tsx`, literals in `HomeLists.test.tsx` updated). **For ticket 18**: "🗑 delete" goes after it. "⧉ Copy as new session" is in `SessionTopBar` itself, after `{children}` (Start over) and before the model select, so every screen has it. The Finished screen has it between "＋ New session" and "← Back to Grill home". All three are plain navigation, so they stay enabled while Claude is busy.
    - `.copy-banner` style appended to `styles.css`.
  - **Tests**: `server/api/copy.test.ts` (prefill, the copy keeping water-cycle.docx, dropping notes.md and adding ice.txt with sha256 literals, the original's folder compared file by file, the copy's brief request without a conversation id, refusals that write nothing, kept-name precedence). jsdom: `NewSessionForm.test.tsx` (copy mode), the new `screens/HomePage.test.tsx` (heading, banner, no folder bar, prefill failure) and `SessionTopBar.test.tsx` (button order and target). The spec's agreed jsdom list doesn't name these. I added them because the app couldn't be run and the guide's strings needed a check.
  - **Not checked by running the app**: parallel implementers share the dev ports, so I didn't start `npm run dev:fake`. Only the tests above cover this ticket. The merger should click through once: "⧉ copy" on a home row, "⧉ Copy as new session" in the top bar and on the Finished screen, remove a kept Document, drop a new one, Start, and check that the original is unchanged.
