# 01: Spike: `/teach` on the real SDK

**What to build:** Prove that Learn's Claude integration works before anything is built on it. `/teach` has never been run live: the Grill spike only showed `teach` is installed under its bare name. Write `server/claude/learnInstructions.md` verbatim from guidance/03-CLAUDE-INTEGRATION.md §3.5, then run a throwaway script (or a first live test) against the real SDK with the app's Learn options (§3.2 with `mode: "learn"`, Learn's skills, `strictMcpConfig`, `high` effort) on a tiny PDF. Spec: `.scratch/learn-mode/spec.md` (Scope and sequencing, Further Notes).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] `learnInstructions.md` is the guide's §3.5 text verbatim, loaded like `grillInstructions.md`
- [x] A brief whose prompt starts with `/teach ` returns structured output that validates against the brief reply schema
- [x] A lesson call resuming that conversation (guide §3.6 lesson prompt, a draft lesson reply schema with the quiz shape) returns schema-valid output
- [x] A lesson call in a fresh conversation, with `/teach ` first and the fresh-conversation context after "\n\n", returns schema-valid output
- [x] Recorded: whether teach tried to write files, search the web, run commands or question the learner about the mission (and what it did instead); timings per call; whether `/wait-what` still works in a Learn conversation; anything the instructions or options need changed
- [x] The lesson call stays as an opt-in live test (`npm run test:live`)
- [x] Findings are written to `.scratch/learn-mode/spike-findings.md`; any deviation is raised with the user before ticket 02

## Comments

- 2026-10-25: Spike passed every check; findings are in `../spike-findings.md`. `/teach` works as a prompt prefix with structured output, resume and the fresh-conversation context after it; teach never tried to write, search, run commands or question the learner (only `Read` and `StructuredOutput` are offered). Raised with the user before ticket 02:
  1. Reading a PDF by page range fails on this machine: the Read tool needs `pdftoppm` (Poppler), which isn't installed. Whole-PDF reads work. This affects Grill as much as Learn, including page reads of the Office PDF exports.
  2. For a PDF, Claude first looks for extracted text the PDF doesn't have (one wasted turn per fresh call); the instructions are verbatim, so nothing changed.
  - User's decision on 1: they install Poppler (`winget install oschwartz10612.Poppler`); it is recorded as a machine prerequisite in the spec's Further Notes. Not yet installed when ticket 02 started; re-check with `spike/pdfcheck.ts` once it is.
  - 2026-10-25: Poppler 25.07.0 installed by the user; `spike/pdfcheck.ts` now reads page 11 of the 12-page PDF on the first try. Processes started before the install don't see the new PATH, so the app must be restarted.
  - Notes for later tickets:
    - `learnInstructions` is exported from `server/claude/instructions.ts`; the instructions test pattern for Grill (`/^# Learn & Grill\n\nYou are the examiner/`) has a Learn counterpart to write in ticket 03: `/^# Learn & Grill: Learn\n\nYou are the teacher/`.
    - The flat lesson reply (content fields plus `quiz` and `newGlossaryTerms` at the top level) is what the spike sent and Claude filled; ticket 03 can keep that shape and split it into `content` and `quiz` when saving.
    - The second live test in `sdkRunner.live.test.ts` uses `step: "brief"` only because no lesson step exists yet; ticket 03 should switch it to the lesson step and the real schema.
    - Soft word-count failures happen (one in eight questions here), so the soft retry will cost a lesson's time now and then.
