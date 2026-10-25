# 21: Sessions folders

**What to build:** A bar on the Grill home shows the open Sessions folder with a picker to switch, "＋ Add folder…" (type a full path or 📂 Browse… the Windows folder picker) and "Remove from list" (forgets it; nothing deleted; never the last). The list is saved in the settings file and survives restarts. A switch is refused while Claude is working. If the environment fixes the folder, the bar just shows it with the reason. Spec: `.scratch/grill-mode/spec.md` (slice 28); rules and messages per guidance/02-ARCHITECTURE.md §2.3 (Sessions folder switching) and §2.4 (settings.json), UI per 04-UI.md (SessionsFolderBar).

**Blocked by:** 14 (Home lists and resume)

**Status:** ready-for-agent

- [x] Settings file parsed with a loose schema (unknown keys kept), saved atomically, defaulting to the repo's default Sessions folder
- [x] Add: absolute paths only, refuses a single Session's own folder, creates the folder, checks it's writable, adds and opens it; Select: must be listed and exist; Remove: never the last, removing the open one opens the first remaining; all with the guide's messages
- [x] Each Sessions folder gets its own store, service and routes behind one outer app; switching rebuilds them and is refused while any command is queued, with the guide's message
- [x] Browse runs the Windows folder picker on top of the browser with the guide's description and timeout, returning a path or nothing
- [x] Environment-fixed folder: bar shows "📁 Sessions folder: <path> (<reason>)" and all changes are refused
- [x] API-seam tests: add, select, remove, refuse-while-busy, persistence across restart, locked folder

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Wiring** (`server/app.ts`):
    - `createApp` is now the outer app: the Sessions folders routes (`server/api/sessionsFolderRoutes.ts`), then
      `/api/*` forwarded to the open folder's own Hono app (`opened().app.fetch(c.req.raw, c.env)`), then the
      static web app. `openSessionsFolder(folder, deps, sessionsFolders)` (private, in `app.ts`; the guide's
      `composeGrillTutor`) builds store + service + command handlers + `createRoutes` + the JSON 404 for one
      folder. A switch builds a new one and drops the old; the runner, exporter, cache and Claude config dir are
      per app, not per folder.
    - `App` is `{ hono, service, store }` with `service` and `store` as getters that follow a switch, so
      `testApp.whenIdle` keeps working. **For tickets 12, 16 and 18**: anything per Sessions folder (Ingest on the
      store, cancellation, `remove`, Restore) belongs in `openSessionsFolder`; anything per app in `createApp`.
    - `AppDeps` gained `folderPicker: FolderPicker` (required) and `sessionsFolderLock?`. `AppFolders.sessionsFolder`
      is now the default folder, listed alone until another is added. `main.ts` passes
      `createWindowsFolderPicker()` and `sessionsFolderLock(process.env)`.
    - `createRoutes(store, service, sessionsFolders)` takes a third argument, the list for `HomeData`. The error
      mapping moved to the exported `answerError(error, c)` in `routes.ts`, used by both route modules;
      `SessionsFolderError` (new, `server/errors.ts`) → 400.
    - `SessionService.hasQueuedCommands()`: true while any Session's `pending` set (ticket 16's cancellation) is
      non-empty, so the background `start` after a create counts and a cancelled command stops counting.
    - After merging 12: the Ingest (conversion cache) is built once in `createApp` and handed to every
      `openSessionsFolder`; `createRoutes(store, service, ingest, sessionsFolders)`.
  - **Settings and rules** (`server/settings/sessionsFolders.ts`): `readSavedSessionsFolders` (sync, at startup),
    `createSessionsFolderControl → { list, change, refuseIfLocked }`, `sessionsFolderLock(env)`, the `FolderPicker`
    seam with `createFakeFolderPicker` and `createWindowsFolderPicker`.
    - `settings.json` is `z.looseObject`; a save writes the startup settings with the two keys replaced, through a
      temp file and a rename. Nothing is written until the first change. A settings file that isn't JSON or
      doesn't fit is logged and treated as empty, so the next change overwrites it (its other keys are lost then).
      A saved open folder that isn't listed opens the first listed one.
    - Paths: on Windows a full path is a drive path (`D:\…`) or a UNC path; `\Study` is refused. Paths are
      `resolve`d and compared without case. Changes run one at a time.
    - Add of an already listed folder opens it without listing it twice. The busy check runs before and again
      after the folder checks.
    - My wording: "That is one Session's own folder. Add the folder that holds your Sessions.", "<path> is a file,
      not a folder.", "<path> can't be created (<code>).", "<path> can't be written to (<code>)." (write + rename
      probe), "That folder isn't in the list." (select adds " Add it first."), lock reason "set by the SESSIONS_DIR
      environment variable" and refusal "The Sessions folder is set by the SESSIONS_DIR environment variable, so it
      can't be changed here." (Browse is refused the same way). Guide wording kept: "Give the folder's full path,
      e.g. D:\Study\Sessions", "<path> no longer exists. Remove it from the list, or add it again.", "The list
      needs at least one folder.", "Claude is still working on a Session; switch folders once it's done."
    - Browse: `powershell.exe -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -EncodedCommand …`, a
      `FolderBrowserDialog` owned by a hidden `TopMost` form, the guide's description, UTF-8 output, 10-minute
      timeout (a timeout counts as cancelled), `windowsHide`. If PowerShell fails: "The folder picker couldn't
      open. Type the folder's full path instead." Tests only ever use the fake.
  - **API**: `POST /api/sessions-folders` `{ type, folder }` → `SessionsFolders`; `POST /api/sessions-folders/browse`
    → `{ folder: string | null }`. `HomeData.sessionsFolders` added (`sessionsRoot` kept, it is the open folder).
    Shared schemas: `sessionsFoldersSchema`, `sessionsFolderChangeSchema`, `pickedFolderSchema`. Tests:
    `server/api/sessionsFolders.test.ts`. The writable check isn't tested: Windows lets a read-only folder take
    new files, so no test folder could fail it.
  - **UI**: `components/SessionsFolderBar.tsx` above the hero in `HomePage.tsx`; `HomePage` reloads the home data
    after a change (the new-Session form keeps its dropped files and re-checks the name against the new folder).
    The select reuses `.model-select`; "Remove from list" removes the open folder. While a request runs every
    control is disabled and "…" shows. Escape anywhere in the add form closes it. The input's label is "The
    folder's full path" (my wording). Pressing Enter in it adds. A jsdom test (`SessionsFolderBar.test.tsx`)
    pins the guide strings, although the spec's agreed jsdom list doesn't name it, because the app couldn't be
    run. **For ticket 17**: hide the bar in copy mode in `HomePage.tsx`.
  - **Not checked by running the app**: parallel implementers share the dev ports, so I didn't start `npm run
    dev:fake`, and the real Windows folder picker was never opened. The merger should click through once: add a
    folder by typing and by 📂 Browse… (check the dialog shows in front of the browser), switch, remove, restart,
    and start with `SESSIONS_DIR` set.
