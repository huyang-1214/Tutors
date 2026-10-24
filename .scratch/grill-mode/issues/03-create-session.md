# 03: Create a Session from PDF, TXT or MD

**What to build:** From the Grill home, a learner drops PDF, TXT or MD Documents, names the Session (with live name checks), writes Directions, picks a model and presses Start; a Session folder is created holding copies of the Documents and the Session record, and the browser moves to the Session page. No conversion yet. Spec: `.scratch/grill-mode/spec.md` (slice 2, first half); UI per guidance/04-UI.md (DropZone, NewSessionForm), rules per guidance/01-PRODUCT.md §1.3 and 02-ARCHITECTURE.md §2.4, §2.6.

**Blocked by:** 02 (Scaffold)

**Status:** ready-for-agent

- [x] Drop box accepts drops and click-to-browse; unsupported files are listed with their problem; a file dropped elsewhere on the page doesn't open in the browser
- [x] Each file is hashed in the browser; same content twice is left out with the guide's message; files can be removed before Start
- [x] Name is suggested as `<yyyy-mm-dd> <first file name>` until typed; every name rule is checked live in the form and again on the server (including case-insensitive uniqueness)
- [x] The form shows the target folder, the lock note, and disables Start for no Documents, a name problem or a file problem
- [x] SessionStore creates the Session folder with copies of the Documents (sanitised names, `name (2).ext` for clashes) and a schema-valid Session record, written atomically; originals are never modified
- [x] Session ids and file paths are confined to the Sessions folder (API returns 404 otherwise)
- [x] API-seam tests cover create, name rejections (400) and path-safety; jsdom test covers form name errors

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - The drop box hint is built from `shared/fileTypes.ts`, so it reads "PDF, TXT, MD" for now. Tickets 12/13 should add types in the guide's order (PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT, MD) so the label ends up exactly as the guide has it. `.htm` goes in as an extra HTML extension, not a label.
  - The name rules (`shared/sessionName.ts`) have messages the guide doesn't specify; they were written here. The suggestion drops the file's extension ("2026-10-24 Media granularity"). If the suggestion is taken, it adds " (2)", " (3)"…, the same pattern Copy uses.
  - The server rejects a whole batch with no Documents, an unsupported type, an empty file or duplicate content, before writing anything. For now this lives in `SessionStore.create`; ticket 12's Ingest module should take it over along with the cache.
  - `GET /api/sessions/:id/documents/:fileName?as=original|text|pdf` already exists, so file-path confinement has a route to test. It already sends `nosniff` and PDF/plain-text content types. Ticket 06 only needs to check it, and to add `extractedPath`/`pdfExportPath` handling once conversions exist (the store already prefers those paths).
  - `GET /api/sessions` returns only `{ takenNames, sessionsRoot }`; ticket 14 adds the Session lists and damaged folders. The Session view is only `{ session }`; ticket 04 adds `grill`, `busy` and `error`.
  - A damaged `session.json` answers 500 for now; ticket 14 lists damaged folders properly.
  - The Session record keeps the guide's `files` field name and has `notes` with an empty default, as the spec's data shape asks. Ticket 04 adds `briefing`, `ideas` and `glossary`.
  - The Session page is a placeholder (title, Documents, "← Back to Grill home") until ticket 04.
  - Checked by running the app (`--dev --fake-claude` with Vite): drop/browse, duplicate and unsupported messages, suggestion and folder path, Start → Session page, and a correct Session folder on disk. The window-level drop guard was checked by dispatching drag events in the browser, not on an agreed test seam.
