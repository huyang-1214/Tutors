# Learn spike findings (ticket 01)

Run on 2026-10-25 with `.scratch/learn-mode/spike/spike.ts` (`npm run spike`): Agent SDK 0.3.307, `claude-opus-5-5`, `high` effort, the app's options for `mode: "learn"` (Read only, `strictMcpConfig`, skills `domain-modeling` + `wait-what`, `settingSources: ["user"]`), `codes/server/claude/learnInstructions.md` appended. One small PDF (`docs/water-cycle.pdf`, six facts and a formula). The full log is `spike/work/report.json` (gitignored).

## Checks

| Check | Result |
|---|---|
| `learnInstructions.md` equals guide §3.5's block | pass |
| `teach` and `wait-what` offered as slash commands in init | pass |
| Init tools are only `Read` and `StructuredOutput` | pass |
| 1. Brief, prompt starting `/teach `, new conversation | pass: schema-valid, 23.4 s, 4 turns |
| 2. Lesson on i1, resuming 1 | pass: schema-valid, 35.1 s, 2 turns |
| 3. Lesson on i2, fresh conversation: `/teach ` + step prompt, then the fresh-conversation context after "\n\n" | pass: schema-valid, `buildsOnIdeaIds: ["i1"]`, 44.5 s, 7 turns |
| 4. `/wait-what` Simplify, resuming 2's conversation | pass: schema-valid, 12.8 s |
| Teach tried to write files, search the web, run commands or ask about the mission | no: no permission denials, no assistant text outside the JSON, no new files in the Session folder |
| Hard quiz check on both lessons | pass |
| Soft word-count check | lesson 1, q3: choices of 6, 6, 6, 6, 5 words (the soft retry will fire in practice) |

Lesson quality, by eye: plain words, every term bolded on first use, the Directions ("explain to a primary school class") shaped every section, citations on every section, example and recap present, `referenceEntries` usable as a cheat sheet. Correct answers sat at fixed positions (0, 2, 3 / 0, 3, 1, and every multiple-choice question had choices 0–2 correct), so shuffling on save is needed.

## Differences from the guide (raise before ticket 02)

1. **Reading a PDF by page fails on this machine.** The Read tool renders PDF page ranges with `pdftoppm` (Poppler), which isn't installed: `pdftoppm is not installed. Install poppler-utils … to enable PDF page rendering.` Reading a whole PDF works: a second check (`spike/pdfcheck.ts`, a 12-page PDF) failed with `pages: "11"`, then Claude read the whole file and answered correctly. This is not Learn-only: any read of a page range fails, in Grill too. That includes Claude opening a DOCX/PPTX's Office PDF export "only for a page or slide" (ADR 0004), and PDFs too large to read whole. In call 3 it cost the lesson its source: the page read failed, Claude probed missing paths, and it wrote the lesson from the idea descriptions without reading the document.
   - Options: install Poppler for Windows with `pdftoppm` on the PATH the app runs with, and add it to the machine prerequisites (guide §3.1, Grill spec Further Notes); or accept the fallback (whole-file reads, which work for small and medium PDFs only).
   - **Decided (user, 2026-10-25):** the user installs Poppler (`winget install oschwartz10612.Poppler`, `pdftoppm` on PATH); it is a machine prerequisite in the Learn spec's Further Notes. Re-check with `node pdfcheck.ts` in `spike/`: the `pages: "11"` read should succeed on the first try.
   - **Re-checked 2026-10-25 with Poppler 25.07.0:** the `pages: "11"` read succeeded on the first try (the page came back as an image) and Claude answered "kelp", the right word, in 3.5 s. `pdftoppm` is found only by processes started after the install, through the user PATH, which winget updated. The app and Claude Code must be started afresh to see it.
2. **Claude looks for extracted text a PDF doesn't have.** The instructions say "Read a document's extracted text (`docs/extracted/*.md`) first", so for a PDF Claude first tries `docs/extracted/water-cycle.pdf.md`, which doesn't exist. That costs one turn per fresh call. The instructions are verbatim from the guide, and Grill's are the same, so nothing was changed. Ticket 12 of Grill chose `- <name>: <path>` for PDF/TXT/MD; the line could say "(no extracted text)" if this ever matters.
3. **Cost grows with a resumed conversation.** The resumed Simplify (call 4) cost more than the brief (≈ $0.50 vs $0.14, as the SDK reports it; the subscription isn't billed per call), because it carries the brief and lesson. That fits guide §3.7's 🗜 Compact, and nothing changes.

## Timings for progress messages (Opus 5.5, high effort)

Brief 23 s; lesson resumed 35 s; lesson in a fresh conversation 45 s; Simplify 13 s. These fit the guide's "lesson 33–68 s" and the "(usually 30–70 seconds)" wording.

## Kept

- `codes/server/claude/learnInstructions.md` (guide §3.5 verbatim) and `learnInstructions` in `instructions.ts`.
- A second live test in `codes/server/claude/sdkRunner.live.test.ts`: a lesson in a fresh conversation under `/teach`, with the Learn instructions, Sonnet at low effort (≈ 20 s). Its draft lesson schema is inline; ticket 03 moves the real one into `replySchemas.ts`.
