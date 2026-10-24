# 12: Conversion cache and text converters

**What to build:** DOCX, HTML, XLSX and CSV Documents are accepted and converted to text with labelled locations Claude can cite; a Document converted before, in any Session and under any name, is reused from a cache keyed by its content hash and converter version. The new-Session form shows per file "✓ already converted" or "will be converted" before Start, and progress while converting. Spec: `.scratch/grill-mode/spec.md` (slice 10); converters and cache per guidance/02-ARCHITECTURE.md §2.4, UI per 04-UI.md (NewSessionForm).

**Blocked by:** 03 (Create a Session)

**Status:** ready-for-agent

- [ ] Converters per the guide's table: DOCX via mammoth → turndown (escaping disabled), HTML via turndown with script/style/head removed, XLSX one table per non-empty sheet (ISO dates, formula results, rich text joined), CSV via an RFC 4180 parser (quotes, doubled quotes, newlines in quotes, BOM)
- [ ] Cache entries are built in a temp folder and renamed, complete only once their metadata is written last; a concurrent winner is fine; converter version bump forces re-conversion
- [ ] Document check endpoint returns per file `none` / `cached` / `needed` and any problem; the form shows "checking…", the tags, and treats a failed check as "will be converted"
- [ ] A batch with a duplicate, empty or unsupported file is rejected whole before anything is written
- [ ] Creating shows "⏳ Converting n new files, reusing m…"
- [ ] Ingest-seam tests on fixture files: cache hit across names, re-convert on change and on version bump, rejections, originals unchanged by hash, location labels per type
