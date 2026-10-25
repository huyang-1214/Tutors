# 01: Settings store and the Language API

**What to build:** The Language Setting exists on the server: saved in `settings.json`, read and changed through `GET`/`PUT /api/settings`, English by default. A Settings store becomes the only reader and writer of the settings file, so a Language save and a Sessions-folders save can never overwrite each other. Spec: `.scratch/language/spec.md` (Implementation Decisions: Settings; default English).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Settings store: holds the settings in memory, keeps unknown keys, merges each change into the in-memory copy and writes atomically; a known key that fails its schema is dropped on its own, as today
- [ ] `language: "en" | "zh"` in the settings schema; missing or invalid means English
- [ ] The Sessions-folders code saves through the store instead of its startup copy
- [ ] `GET /api/settings` → `{ language }`; `PUT /api/settings` `{ language }` validates, saves, returns `{ language }`; invalid → 400
- [ ] A Language getter (read at use, never captured) is available to the rest of the server for tickets 02 and 08
- [ ] `Language` type and schema exported from the shared schemas for the web app
- [ ] API-seam tests: default English; save and read back; invalid value refused; a folder change keeps the Language; a Language change keeps the folders and unknown keys; a fresh app on the same file reads the saved Language

## Comments
