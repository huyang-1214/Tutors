# 06: PDF text for the numbers check

**What to build:** The app reads the text layer of PDF Documents, so the numbers check works on Visuals that cite a PDF. Today a PDF has no text, so any chart or table of numbers citing only a PDF is dropped after the retry unless it has `workedOutFrom`. The learner chose this over skipping the check for PDFs (2026-10-26). A PDF with no text layer (a scan) can't be checked, so its numbers are kept unchecked rather than dropped. Spec: `.scratch/visuals/spec.md` (Numbers check); ticket 01's and 03's Comments (`visualProblem`, `DocumentTexts`, `documentTextsOf`).

**Blocked by:** 01 (checks), 03 (`documentTextsOf`)

**Status:** ready-for-agent

- [x] A PDF's text layer is read with a PDF text library added as a direct dependency (pure JavaScript, no native build, works offline; e.g. `unpdf` or `pdfjs-dist`), page by page, joined into one text
- [x] It works for PDFs in Sessions made before this ticket, with no re-ingest: the text is read lazily the first time a check needs it, and cached by the PDF's content hash in the cache folder (written atomically like the conversion cache), so later Lessons don't read it again
- [x] Office Documents' PDF exports are not read; their extracted text is already used
- [x] `documentTextsOf` gives a PDF's text; reading failure, an encrypted PDF or an empty text layer gives no text
- [x] The numbers check: when a Visual has no `workedOutFrom` and **every** Document it cites has no text, its numbers are not matched (kept unchecked) instead of failing; if any cited Document has text, the rule is unchanged (a number must appear in a cited Document that has text). Shape and label limits still apply
- [x] Nothing else changes: what Claude reads, the source viewer, Ingest's records and the extracted Markdown files stay as they are
- [x] Unit tests: the numbers check with a text-less cited Document, a mixed pair, a PDF's numbers found; reading a small generated PDF fixture (committed under a test fixtures folder) and a PDF with no text layer. API-seam test: a Lesson on a PDF Document keeps a Visual whose numbers are in the PDF and drops one whose numbers aren't
- [x] Spec's Numbers check line and ticket 01's rule updated to say how PDFs and text-less Documents are handled

## Comments

- 2026-10-25: Built.
  - **Library**: `unpdf` 1.8.1 (MIT, no dependencies; it bundles a serverless build of Mozilla's pdf.js, Apache-2.0). Pinned exactly like the other dependencies. It is pure JavaScript and runs in-process on Node, with no worker file and no canvas. I took 1.8.1 rather than 1.9.1, which was a week old.
    - pdf.js's CMaps and standard fonts come from `pdfjs-dist`, which isn't installed, and unpdf runs fine without them. A PDF using one of the predefined CJK CMaps may give little or garbled Chinese text. Digits in common fonts read fine.
  - **Reading** (`server/ingest/pdfText.ts`):
    - `readPdfText(bytes: Uint8Array): Promise<string>` gives each page's text in order, joined by a blank line. A scan gives `""`, and so do a password-locked PDF and bytes that aren't a PDF (it never throws). pdf.js is given a copy of the bytes, with `verbosity: 0`.
    - `createPdfTexts(cacheDir): PdfTexts`, and `textOf(sha256, readPdf: () => Promise<Uint8Array>): Promise<string>`. It reads the cache entry `<cacheDir>/<sha256>-pdf-text-v1.txt`, and only calls `readPdf` when that entry is missing. Then it writes the entry with `writeTextAtomically`, through a temp file and a retried rename.
    - `""` is cached too, so a scan isn't parsed again. If `readPdf` throws (the copy is gone), it gives `""` and caches nothing. If the cache write fails, the text is still returned.
    - The version (`pdfTextVersion`) is in the file name, so a change to how text is read can be bumped, as `converterVersion` is.
    - It is a single file, not a conversion cache folder: there is one thing to write, and a rename makes it atomic. Ingest's tests that list the cache folder are unaffected, because nothing is written until a Lesson runs.
  - **Wiring**:
    - `createLearnTutor(runner, language, pdfTexts)`: the third parameter is new and required. `createApp` builds one `createPdfTexts(folders.cacheDir)` beside Ingest, so it outlives a Sessions folder switch. The live test passes one too.
    - `documentTextsOf(session, sessionFolder, pdfTexts)` gives these texts:
      - a Document with `extractedPath` (Office, CSV, HTML): its extracted text, as before. A Word or PowerPoint `pdfExportPath` is never read.
      - TXT/MD: the copy, as before.
      - PDF (`readAsItIs(type) === "pdf"`): `pdfTexts.textOf`. Its `readPdf` reads the copy inside the Session folder and checks it against the record's `sha256`. A copy that has changed throws, so it gets no text, and a wrong text is never cached under the hash.
    - A text that is empty or only whitespace is left out of the map, for every type.
    - All PDFs are still read before the Claude call, as all Documents were (ticket 03). Only the first Lesson on a PDF pays the read; later ones get it from the cache.
  - **Numbers check** (`shared/visualChecks.ts`, `numbersProblem`):
    - Of the files a Visual cites, a file has text when the map holds a text that isn't only whitespace.
    - If none has text, the numbers check passes. Otherwise the numbers must be in the texts that exist, as before.
    - The problem message still names every cited file. Shape and label checks run first and are unchanged.
  - **Decision where the ticket was silent**: a missing file (not only a scan) also counts as "no text". So a Visual citing only a Document whose copy is gone is now kept unchecked rather than dropped. That falls out of the rule ("every cited Document has no text"). The old unit test "finds no numbers in a Document it has no text for" was replaced.
  - **Fixtures** (`server/ingest/fixtures/`), generated by a small script (not committed) as minimal PDF 1.4 files with Helvetica/WinAnsi text:
    - `interest.pdf`: two pages. Page 1 reads "£1,000 saved at 5% a year." Page 2 reads "After ten years, simple interest gives £1,500.00 / and compound interest £1,628.89."
    - `scanned.pdf`: one grey rectangle, no text.
    - `locked.pdf`: a standard-security `/Encrypt` dictionary whose O and U entries match no password.
    - `codes/.gitattributes` now has `*.pdf binary`, because these PDFs are plain ASCII and `text=auto` would otherwise treat them as text.
  - **Tests**:
    - `server/ingest/pdfText.test.ts` covers reading the fixture, a scan, a locked PDF and junk bytes. For the cache, it covers a first read and then a later app run with no read, `""` cached, and a read failure with nothing cached.
    - `shared/visualChecks.test.ts` "the numbers check" has three new cases: no cited text (including whitespace only), shape and label limits still applying, and a mixed pair.
    - `server/api/lessonVisuals.test.ts` "a Lesson on a PDF Document" covers three cases: a table with the PDF's numbers kept, read once and cached under the hash; one with £1,700 retried and then dropped; one citing a scanned PDF kept unchecked.
  - **Later tickets should know**: a Visual citing only PDFs is now held to their text layer. Fake Claude's table still has `workedOutFrom`, so it passes on any Document.
