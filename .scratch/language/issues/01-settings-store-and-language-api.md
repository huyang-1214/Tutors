# 01: Settings store and the Language API

**What to build:** The Language Setting exists on the server: saved in `settings.json`, read and changed through `GET`/`PUT /api/settings`, English by default. A Settings store becomes the only reader and writer of the settings file, so a Language save and a Sessions-folders save can never overwrite each other. Spec: `.scratch/language/spec.md` (Implementation Decisions: Settings; default English).

**Blocked by:** none

**Status:** ready-for-agent

- [x] Settings store: holds the settings in memory, keeps unknown keys, merges each change into the in-memory copy and writes atomically; a known key that fails its schema is dropped on its own, as today
- [x] `language: "en" | "zh"` in the settings schema; missing or invalid means English
- [x] The Sessions-folders code saves through the store instead of its startup copy
- [x] `GET /api/settings` → `{ language }`; `PUT /api/settings` `{ language }` validates, saves, returns `{ language }`; invalid → 400
- [x] A Language getter (read at use, never captured) is available to the rest of the server for tickets 02 and 08
- [x] `Language` type and schema exported from the shared schemas for the web app
- [x] API-seam tests: default English; save and read back; invalid value refused; a folder change keeps the Language; a Language change keeps the folders and unknown keys; a fresh app on the same file reads the saved Language

## Comments

- 2026-10-25: Built.
  - `server/settings/settingsStore.ts`: `createSettingsStore(settingsFile)` reads the file once (the old `readSettings`, moved here, now also checking `language`) and returns `read()` (a copy), `language()` (`settings.language ?? "en"`) and `save(change)`. Saves run one at a time; each merges its change into the copy left by the one before, writes it with `writeJsonAtomically`, and only then replaces the in-memory copy, so a failed write changes nothing. The file schema is `SettingsFile` (loose object: `sessionsFolders`, `currentSessionsFolder`, `language`).
  - `server/settings/sessionsFolders.ts`: takes `settings: SettingsStore` instead of `settingsFile`; `readSavedSessionsFolders` became the private `savedSessionsFolders(settings, defaultFolder)`; `saveSettings` is gone. A folder change saves only `{ sessionsFolders, currentSessionsFolder }`.
  - `server/api/settingsRoutes.ts`: `GET`/`PUT /api/settings`, mounted on the outer app beside the Sessions-folders routes, so they work with `SESSIONS_DIR` set and across a folder switch. An invalid body is a `ZodError`, answered by `answerError` as 400 `{ error: "Invalid request." }` (the same English message as every other invalid request).
  - `shared/schemas.ts`: `languageSchema`/`Language` (`"en" | "zh"`) and `settingsSchema`/`Settings` (`{ language }`, the API's shape, for the web app's `api.ts` in a later ticket).
  - Tests: `server/api/settings.test.ts` (9 tests). The existing Sessions-folders tests pass unchanged.
  - Decisions where the spec was silent: the startup log messages for an unreadable file now say "the default settings are used" instead of "the default Sessions folder opens". A `PUT` with extra keys ignores them (only `language` is saved). Nothing is written until a change is saved, so a fresh app still leaves no settings file.
  - For tickets 02 and 08: the store is `const settings` inside `createApp` (`server/app.ts`). Pass the getter itself, `settings.language` (a `() => Language`; it doesn't use `this`), into `openSessionsFolder` and on to the tutors/commands, and call it at the moment a request or text is built. Don't call it once and keep the value.
