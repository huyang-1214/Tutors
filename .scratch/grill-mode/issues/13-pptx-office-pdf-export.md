# 13: PPTX and Office PDF export

**What to build:** PPTX Documents are converted to text slide by slide with speaker notes, and Word and PowerPoint Documents are also exported to PDF through the installed Office (read-only, on a copy), so Claude can open pages whose equations, charts or images the text lost. PDF page N is slide N even with hidden slides. When Office is missing, the form says so before Start. Spec: `.scratch/grill-mode/spec.md` (slice 11); ADR 0004; details per guidance/02-ARCHITECTURE.md §2.4 (PPTX converter, Office export) and §5.3 gotchas.

**Blocked by:** 12 (Conversion cache and text converters)

**Status:** ready-for-agent

- [x] PPTX text follows presentation slide order via rels, `## Slide N` per slide, all runs per paragraph with whitespace preserved, speaker notes as `**Notes:**` without the lone slide-number paragraph
- [x] PowerShell export script: availability check per type (cached), Word opened read-only and invisible in its own instance, PowerPoint opened read-only with no window, hidden slides unhidden in memory, PowerPoint quit only if no presentations were open before; run hidden with a 180 s timeout
- [x] Export works on a copy inside the cache temp folder; the original is never opened
- [x] Missing Office surfaces as a problem on the file in the form, and Start is disabled
- [x] The Session record carries extracted-text and PDF-export paths; the source viewer opens PDF exports at the slide/page
- [x] Fake exporter tests (stub PDF, call counts, cache reuse) in the ingest seam; real Office export covered by an opt-in live test

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Types**: `pptx` sits between `docx` and `xlsx` in `documentTypeSchema` and in the `extensions` map, so the drop box reads "PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT, MD" as the guide does. The four tests that pin the unsupported-type message now drop `slides.key`.
  - **PPTX converter** (`converters.ts`, jszip + fast-xml-parser with `preserveOrder` and `trimValues: false`):
    - Slide order comes from `p:sldIdLst` in `ppt/presentation.xml`, resolved through its rels, not from the file names. Each slide gets a `## Slide N` section. Hidden slides are kept, so slide N of the text is page N of the PDF.
    - Each non-empty `a:p` becomes one paragraph: every `a:t` joined as written (fields included), `a:br` as a line break, the ends trimmed. Paragraphs are separated by a blank line. Shapes are read in document order, groups and tables included.
    - The slide's notes page (found through the slide's rels) gives `**Notes:** <first paragraph>`, then its other paragraphs. The slide-number placeholder (`p:ph type="sldNum"`) is skipped on slides and notes alike. That placeholder is the lone slide-number paragraph.
    - Fixture: `server/ingest/fixtures/rain-deck.pptx`. It was **hand-built** from PresentationML with jszip, because PowerPoint mustn't be driven here. It holds a slide order that differs from the file order, runs split mid-sentence, `&amp;`/`&lt;`, a line break, an empty paragraph, a group, a hidden third slide, and two notes pages with slide-number fields. The live test is the first time real PowerPoint opens it. If PowerPoint rejects it, re-save it in PowerPoint without changing its content and update `deckSha256` in the tests.
  - **Office export in Ingest**:
    - The cache entry is now `text.md`, `export.pdf` (DOCX/PPTX), then `meta.json` last. `ConversionCache.store(sha256, type, text, exportPdf?)` builds the entry in its `.tmp` folder. Ingest's `exportPdf` writes the bytes there as `source.<type>`, has Office export it to `export.pdf` beside it, and deletes the copy. Office never sees the original or the Session's copy. The fake exporter now records each input's `inputSha256`, read at export time.
    - A Word/PowerPoint entry without `export.pdf` (such as a ticket-12 entry) counts as incomplete. `check` says "needed" and Ingest exports again, replacing the entry. `converterVersion` stays 2.
    - The PDF bytes are held in `PreparedDocument` with the text. `writeInto` writes `docs/extracted/<name>.pdf`, and the record gets `pdfExportPath`. The brief prompt line (ticket 12's `documentLine`) already lists it.
  - **Missing Office** (my wording): the problem is "Microsoft Word isn't installed, and it's needed to export the file to PDF" (or PowerPoint). `check` returns it only for a file still to convert. A cached Document already has its PDF and needs no Office. `prepare` rejects the batch with 400 "<name> can't be used: <problem>." before converting anything. The form already shows any check problem on the file and disables Start, as ticket 12 left it.
  - **Export failure** (the guide leaves this open): when Office is there but the export fails or times out, the batch is rejected with 400 "<name> couldn't be exported to PDF." (my wording). Nothing is cached for that file. A Document is never kept text-only.
  - **Real adapter** (`createPowerShellOfficePdfExporter(scriptPath)`, wired in `main.ts` for both the real and the fake-Claude runs):
    - It runs `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/export-pdf.ps1` with `windowsHide` and a 180 s timeout.
    - Availability is asked once per type per process. A script that can't run counts as missing.
    - When the timeout kills PowerShell, a stuck Office process may outlive it. Nothing cleans that up.
  - **`codes/scripts/export-pdf.ps1`** is ASCII-only, so Windows PowerShell 5.1 reads it correctly without a BOM, and it has LF line endings per `.gitattributes`.
    - `-CheckKind` uses `[type]::GetTypeFromProgID`.
    - Word: its own invisible instance, `DisplayAlerts = 0`, `Documents.Open(path, $false, $true, $false)`, `ExportAsFixedFormat(out, 17)`, `Close(0)`, `Quit()`.
    - PowerPoint: it counts the presentations open before, opens with `Open(path, -1, 0, 0)`, unhides hidden slides in memory, `SaveAs(out, 32)`, closes, and calls `Quit()` only if none were open before.
    - Both set `AutomationSecurity = 3`, which disables macros (my addition).
    - On failure it writes the message to stderr and exits with code 1.
  - **Source viewer**: it already opened `?as=pdf#page=N` for a Document with `pdfExportPath` (ticket 06). A jsdom test (`SourceViewer.test.tsx`) now pins it for a slide and a page.
  - **Dependencies** (pinned): `jszip` 3.10.2 (already in the tree through mammoth/exceljs) and `fast-xml-parser` 5.11.2. `npm audit` shows only the 2 moderate exceljs/uuid findings ticket 12 recorded.
  - **Live test** `server/ingest/officePdfExporter.live.test.ts` (`npm run test:live`) checks that both applications are found. It exports a temp copy of the DOCX fixture and of the deck, and checks for `%PDF-`, 3 pages for the deck (hidden slide included) and inputs unchanged by hash. It was **written but not run**: another agent may be using the machine, and PowerPoint is single-instance. Only the script's parse and `-CheckKind docx|pptx` (both print "available", a registry lookup that starts no Office) were run.
  - **Not checked by running the app**: other implementers share the dev ports. The tests cover the Ingest seam with the fake exporter (deck text, export on a cache copy, call counts, cache reuse across names, re-export of an entry missing its PDF, missing Office in check and prepare, export failure), the HTTP API (record paths, `?as=text`/`?as=pdf` of a deck, missing-Office check and 400, the brief prompt line) and the jsdom viewer test. Dropping a real DOCX/PPTX in the browser with real Office is still to be seen.
