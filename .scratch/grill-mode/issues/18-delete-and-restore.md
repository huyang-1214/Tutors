# 18: Delete and Restore

**What to build:** "🗑 delete" asks whether to also delete the folder. No (default) hides the Session, restorable with all progress; Yes deletes the folder and its Claude conversation files. Running Claude work for that Session is cancelled first; originals and the cache are never touched. "↺ Restore" lists removed Sessions to bring back, or copies a Session folder in from elsewhere into a fresh Claude conversation. A tab showing a removed Session is sent home. Spec: `.scratch/grill-mode/spec.md` (slice 16); UI per guidance/04-UI.md (DeleteSessionDialog, RestoreSessionDialog), rules per 01-PRODUCT.md §1.3 and 02-ARCHITECTURE.md §2.6.

**Blocked by:** 14 (Home lists and resume)

**Status:** ready-for-agent

- [x] Delete dialog text, radios and buttons as the guide gives them; keep-folder sets removed-at and hides the Session from lists
- [x] Delete-with-folder removes the Session folder and the Claude projects folder derived from its path (non-alphanumerics → dashes, case-insensitive), honouring the config-directory override
- [x] All queued and running commands for the Session are cancelled before deletion
- [x] Removed-Sessions endpoint and Restore dialog list removed Sessions with progress; Restore clears removed-at
- [x] Restore from another folder validates the folder, requires a free name, copies it in, and drops each Mode's stored Claude conversation id
- [x] The Session events stream sends `removed` and ends; the page forgets the route and goes to Grill home
- [x] API-seam tests: keep-folder delete → restore with progress; delete-with-folder removes transcripts; restore from elsewhere; jsdom tests for both dialogs

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **API**: `DELETE /api/sessions/:id?deleteFolder=true|false` → 204 (a missing `deleteFolder` means false; any other value → 400 "Invalid request."; an unknown Session → 404). `GET /api/removed-sessions` → `RemovedSessions { sessions: SessionListItem[] }`, most recently removed first. `POST /api/restore` with `{ sessionId }` or `{ externalFolder }` (`restoreRequestSchema`, strict) → the restored Session's `SessionView`. Restoring a Session that isn't removed just returns its view.
  - **A removed Session is unknown to the app** (my decision; the guide only says it leaves the list): `GET /api/sessions/:id`, its events stream and every command answer 404 "Session not found." until it is restored, so nothing can write into it (story 100). The check is `readLive` in `service.ts` (on `view` and before each command runs). The store itself still reads removed Sessions (Restore needs it).
  - **SessionService**:
    - `remove(sessionId, { deleteFolder })` calls `cancel(sessionId)` with no filter, waits for `whenIdle`, then `store.remove`. A command sent while that runs is cancelled at once.
    - Then every subscriber gets `{ type: "removed" }` and the listeners are cleared. Subscribers now get `SessionEvent`s (`SessionListener`), not bare views.
    - A command cancelled by a Delete is answered after the Session is gone, so its POST gets 404 rather than 200. It leaves no `view.error` and logs nothing. `deleteRestore.test.ts` checks this after a Restore ("cancels the grade in flight first…").
    - **For ticket 19**: that test covers "Delete leaves no error on the view". Cancellation is still recognised by the aborted signal, not by the error type.
    - After a keep-folder Delete, the in-memory busy/error state is kept. After a folder Delete it is dropped, so a new Session that takes the name starts clean.
    - The background `start` after a create no longer logs a `SessionNotFoundError` (a Delete while "Reading documents…").
  - **SessionStore**:
    - New `listRemoved`, `remove`, `restore`.
    - Keep-folder Delete writes `removedAt` without stamping `updatedAt`, and Restore clears it the same way. A restored Session keeps its place in the list by when it last changed (my reading).
    - Folder Delete finds the projects folder with ticket 16's `transcriptsFolder` before removing the Session folder, then removes both (`maxRetries: 10`).
    - `listFolder`'s record reading moved into a module-level `readRecords(folder)`, shared by restore-from-elsewhere. A damaged folder can't be deleted yet: `remove` reads the record first, so it answers 500.
  - **Restore from another folder** (the guide left the rules open; all my reading):
    - The folder's base name becomes the new Session's id, and `session.json`'s `id` is rewritten to it. The title is kept.
    - Checks, in order:
      - a full path (ticket 21's `isFullPath`, now exported from `settings/sessionsFolders.ts`): "Give the folder's full path, e.g. D:\backup\Media granularity";
      - the folder exists: "There's no folder at “<path>”.";
      - the name fits the format: "The folder name “X” can't be a Session's name. <rule>";
      - the name is free, case-insensitively: the usual "A Session called “X” already exists in this folder.";
      - the records: "That folder isn't a Session that can be restored: <problem>", where the problem is the home's damaged-folder text ("session.json is missing.", "… isn't JSON.", "… doesn't fit the Session's records (…)", the same for grill/grill.json) or "<path> is missing." for any Document file named in the record (copy, extracted text, PDF export) that isn't inside the folder.
    - Errors: format and taken-name problems are `SessionNameError`; the rest are the new `InvalidFolderError` (`server/errors.ts`). Both answer 400 through `answerError`.
    - The whole folder is copied (`fs.cp`). Then `removedAt` and Grill's `sdkSessionId` are dropped, `GLOSSARY.md` and `summary.md` are re-rendered, and the copy is removed again if any of that fails. The next call gets ticket 16's fresh-conversation prefix (tested on a `hint`).
    - **For the Learn spec**: drop Learn's conversation id in `copyIn` as well.
  - **UI**:
    - New `components/Dialog.tsx` (overlay, `role=dialog` named by its `h2`, Escape or an outside click cancels). `StartOverDialog` now uses it too.
    - `DeleteSessionDialog({ session, sessionsRoot, onCancel, onDeleted })` and `RestoreSessionDialog({ sessionsRoot, onClose })` call `api.ts`'s new `deleteSession`, `fetchRemovedSessions` and `restoreSession` themselves. Their jsdom tests stub `fetch`.
    - `HomeLists` takes `onChanged` (HomePage's `reload`). It adds "↺ Restore" beside the "Recent sessions" heading and " · 🗑 delete" at the end of each row; the row literals in `HomeLists.test.tsx` changed. **For ticket 17**: "⧉ copy" goes before "🗑 delete" in the same row.
    - `localDate` moved to `web/src/localDate.ts`.
    - My wording: a failed Delete shows the API text or "Couldn't reach the server." (the guide gives that line for Restore only). Restore rows show `updatedAt` as the date, like the home rows. "✕" has the tooltip "Close". While a request runs, the Delete and Restore buttons are disabled.
    - Restore opens the Session with `navigate(sessionPagePath(id))`. The SSE `removed` event already forgot the route and went home through ticket 14's `useSession`, so that part needed no change here.
  - **Not checked by running the app**: parallel implementers share the dev ports, so I didn't start `npm run dev:fake`. Only `server/api/deleteRestore.test.ts` (17 tests) and the jsdom tests (`DeleteSessionDialog`, `RestoreSessionDialog`, `HomeLists`) cover this ticket. The merger should click through once:
    - Delete keeping the folder, then ↺ Restore;
    - Delete with the folder (and check `~/.claude/projects/<derived>` is gone);
    - restore from a copied folder;
    - a second tab on the Session going home when it is deleted;
    - the radio layout in dark mode.
