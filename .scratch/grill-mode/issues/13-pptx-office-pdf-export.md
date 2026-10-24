# 13: PPTX and Office PDF export

**What to build:** PPTX Documents are converted to text slide by slide with speaker notes, and Word and PowerPoint Documents are also exported to PDF through the installed Office (read-only, on a copy), so Claude can open pages whose equations, charts or images the text lost. PDF page N is slide N even with hidden slides. When Office is missing, the form says so before Start. Spec: `.scratch/grill-mode/spec.md` (slice 11); ADR 0004; details per guidance/02-ARCHITECTURE.md §2.4 (PPTX converter, Office export) and §5.3 gotchas.

**Blocked by:** 12 (Conversion cache and text converters)

**Status:** ready-for-agent

- [ ] PPTX text follows presentation slide order via rels, `## Slide N` per slide, all runs per paragraph with whitespace preserved, speaker notes as `**Notes:**` without the lone slide-number paragraph
- [ ] PowerShell export script: availability check per type (cached), Word opened read-only and invisible in its own instance, PowerPoint opened read-only with no window, hidden slides unhidden in memory, PowerPoint quit only if no presentations were open before; run hidden with a 180 s timeout
- [ ] Export works on a copy inside the cache temp folder; the original is never opened
- [ ] Missing Office surfaces as a problem on the file in the form, and Start is disabled
- [ ] The Session record carries extracted-text and PDF-export paths; the source viewer opens PDF exports at the slide/page
- [ ] Fake exporter tests (stub PDF, call counts, cache reuse) in the ingest seam; real Office export covered by an opt-in live test
