# 12: Conversion cache and text converters

**What to build:** DOCX, HTML, XLSX and CSV Documents are accepted and converted to text with labelled locations Claude can cite; a Document converted before, in any Session and under any name, is reused from a cache keyed by its content hash and converter version. The new-Session form shows per file "✓ already converted" or "will be converted" before Start, and progress while converting. Spec: `.scratch/grill-mode/spec.md` (slice 10); converters and cache per guidance/02-ARCHITECTURE.md §2.4, UI per 04-UI.md (NewSessionForm).

**Blocked by:** 03 (Create a Session)

**Status:** ready-for-agent

- [x] Converters per the guide's table: DOCX via mammoth → turndown (escaping disabled), HTML via turndown with script/style/head removed, XLSX one table per non-empty sheet (ISO dates, formula results, rich text joined), CSV via an RFC 4180 parser (quotes, doubled quotes, newlines in quotes, BOM)
- [x] Cache entries are built in a temp folder and renamed, complete only once their metadata is written last; a concurrent winner is fine; converter version bump forces re-conversion
- [x] Document check endpoint returns per file `none` / `cached` / `needed` and any problem; the form shows "checking…", the tags, and treats a failed check as "will be converted"
- [x] A batch with a duplicate, empty or unsupported file is rejected whole before anything is written
- [x] Creating shows "⏳ Converting n new files, reusing m…"
- [x] Ingest-seam tests on fixture files: cache hit across names, re-convert on change and on version bump, rejections, originals unchanged by hash, location labels per type

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Ingest** (`server/ingest/ingest.ts`, `createIngest({cacheDir, exporter, converterVersion?})`):
    - `check(files)` gives `{name, conversion, problem?}` per file. `prepare(dropped)` checks the whole batch, then converts what the cache lacks, and returns `{documents, writeInto(sessionFolder)}`. Nothing in a Session is written before `writeInto`.
    - The batch checks (no Documents, unsupported type, empty, same content, safe names, `name (2).ext`) moved here from `SessionStore.create`. `createSessionStore(sessionsFolder, ingest)` now takes the Ingest. `create` checks the name, then `ingest.prepare`, then makes the folder, then `writeInto` and the record.
    - A file that won't convert (a damaged DOCX/XLSX) rejects the batch with 400 "<name> couldn't be converted to text." (my wording). Conversions done earlier in that batch stay in the cache, which is harmless.
    - Converted text is held in memory between `prepare` and `writeInto`, so the cache entry is never read after the race that writes it.
  - **Cache** (`server/ingest/conversionCache.ts`): `<cacheDir>/<sha256>-v2/text.md` + `meta.json` `{sha256, type, converterVersion, convertedAt}`, written last.
    - Built in `<entry>.<uuid>.tmp/` and renamed into place. If the rename fails and a complete entry is there, another Session won. If an entry has no readable `meta.json`, it is unfinished: it counts as a miss and is replaced.
    - `converterVersion` starts at **2**, the guide's "currently 2". The same bytes dropped as another type (a `.csv` that is also a `.html`) miss the cache, and their text isn't cached.
  - **Converters** (`server/ingest/converters.ts`, `convertToText(name, type, bytes)`): Markdown ending in one newline.
    - DOCX: mammoth → turndown with atx headings, `-` bullets and `escape = t => t`. Turndown's list items come out as `-   item` (three spaces), its default.
    - HTML: the head is cut out with a regex first, because turndown parses a fragment and the `<title>` text spilled into the output. Then script/style/head/title are removed.
    - XLSX and CSV: `## Sheet: <name>` then a Markdown table whose first row is the header. These gaps the guide leaves were filled as follows:
      - Fully empty rows and trailing empty cells are dropped, and a sheet with nothing left is skipped.
      - `|` is escaped as `\|`, and line breaks inside a cell become `<br>`.
      - A date is `YYYY-MM-DD` at midnight, else `YYYY-MM-DDTHH:MM:SS`. Booleans are `TRUE`/`FALSE`, and errors show as their code (`#DIV/0!`).
      - A CSV is titled by its file stem (`gauges.v2.csv` → `gauges.v2`), and the BOM is dropped.
    - Word text has no page labels: those come with ticket 13's PDF export.
  - **Fixtures**: `server/ingest/fixtures/water-cycle.docx` (made in Word) and `rainfall.xlsx` (made in Excel: a date, a formula, a rich-text cell, an empty sheet, a pipe in a cell). HTML and CSV are inline in the tests.
  - **Types**: `documentTypeSchema` is now `pdf, docx, xlsx, csv, html, txt, md`, so the hint reads "PDF, DOCX, XLSX, CSV, HTML, TXT, MD". `.htm` counts as HTML. For ticket 13: put `pptx` between `docx` and `xlsx` in both `schemas.ts` and the `extensions` map in `fileTypes.ts`, then update the two pinned unsupported-type messages (`sessions.test.ts`, `NewSessionForm.test.tsx`) and the ones in `ingest.test.ts` and `documents.test.ts`. `isConverted(type)` in `fileTypes.ts` is true for everything but PDF/TXT/MD.
  - **API**:
    - `POST /api/documents/check` takes `{files: [{name, sha256}]}` and answers `{files: DocumentCheck[]}` in the same order. Its schemas are `documentCheckRequestSchema` and `documentChecksSchema` in `shared/schemas.ts`.
    - `?as=original` of a converted type is now `application/octet-stream` with `content-disposition: attachment; filename*=UTF-8''<RFC 5987-encoded name>`. `?as=text` serves `extractedPath`. A converted type never falls back to its original bytes for `text`.
  - **Claude**: the brief prompt and ticket 16's fresh-conversation prefix both list Documents with the one `documentLine` in `tutor.ts`. The merge with 16 kept a single helper. PDF/TXT/MD keep `- <name>: <path>`, which is my choice, since the guide gives a line only for converted files. A converted Document reads `- <name>: text <extractedPath>`, plus `; PDF <pdfExportPath> (open it only for pages with equations, charts or images)` once it has a PDF export. 16's own helper had dropped `text ` when there was no PDF.
  - **For ticket 13**:
    - `IngestOptions.exporter` is already passed in (from `app.ts`) but unused.
    - Add `export.pdf` to the cache entry before `meta.json`, hold its bytes in `PreparedDocument` like `text`, and write `docs/extracted/<name>.pdf` + `pdfExportPath` in `writeInto`.
    - Return Office-missing problems from `check`. The form already shows any `problem` from the check on the file and disables Start.
    - The cache's type-mismatch rule (`meta.type` must match) holds for PPTX too.
  - **For ticket 17**: build Copy on `ingest.prepare` with the kept Documents' bytes, so the checks and the cache apply.
  - **UI** (`NewSessionForm.tsx`):
    - Only files that need converting are sent to the check, so a PDF/TXT/MD batch makes no request.
    - Tags: "checking…" while hashing or checking, then "✓ already converted" / "will be converted" / none. A failed check counts as "will be converted" for the converted types only, not for PDF/TXT/MD, which never convert.
    - While creating, the message reads "⏳ Converting 2 new files, reusing 1…". It reads "⏳ Converting 2 new files…" when nothing is reused (my wording), and "⏳ Saving your documents…" when nothing needs converting.
  - **Dependencies** (pinned): `mammoth` 1.13.0, `turndown` 7.2.4, `exceljs` 4.4.0, `@types/turndown` 5.0.6. `npm audit` reports 2 moderate findings: exceljs pulls `uuid` < 11.1.1 (GHSA-w5hq-g745-h8pq, the `buf` argument of v3/v5/v6, which exceljs doesn't use). The only fix npm offers downgrades exceljs to 3.4.0, so it was left.
  - **Not checked by running the app**: other implementers were running in parallel and would have collided on the dev ports. Covered by tests only: the Ingest seam (converters on the fixtures, cache hits, misses, version bump, unfinished entries, concurrent writers, rejections, originals by hash), the HTTP API (check endpoint, Session record, text view, downloads, brief prompt line, unconvertible file) and jsdom form tests (tags, failed check, check problem, creating messages). Dropping real files in the browser and opening a converted Document in the source viewer are still to be seen.
