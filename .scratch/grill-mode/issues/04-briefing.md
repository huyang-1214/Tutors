# 04: Briefing written by Claude

**What to build:** After Start, the Session page shows "Reading documents…" and then a read-only Briefing: Claude's plain summary, 5–12 Key ideas with sources, and the starting Session glossary. This brings in the per-Session command queue with live updates, the Grill Tutor's shared step caller, and the safe renderer every Claude text goes through. Spec: `.scratch/grill-mode/spec.md` (slice 2, second half); prompts and instructions per guidance/03-CLAUDE-INTEGRATION.md §3.3, §3.4, §3.6 (brief), UI per 04-UI.md (BriefingScreen, MathText).

**Blocked by:** 03 (Create a Session)

**Status:** ready-for-agent

- [x] Creating a Session starts Grill's `start` command in the background; the page shows the busy message with the expected wait, then the Briefing, updated live over the Session events stream
- [x] SessionService runs commands for one Session strictly in order and publishes every new view to subscribers
- [x] The Grill instruction file is copied verbatim from the guide and appended to the system prompt; the brief prompt matches the guide
- [x] Step caller: schema validation, hard and soft checks, one automatic retry with the rejection appended, location normalisation to the Session's own file names, new glossary terms merged case-insensitively; the returned Claude conversation id is stored on Grill progress (stage `briefing`)
- [x] Key ideas get ids `i1…` in order; the Session glossary file is rendered in the Session folder on every write
- [x] Safe renderer escapes everything first, then renders inline maths, `**bold**`, `*italic*`, and glossary tooltips on first use; "$5 and $10" stays text; renderer has its own table-driven tests
- [x] A failed brief shows "Claude couldn't read the documents: <msg>" with Retry
- [x] API-seam test drives create → Briefing with the scripted runner and asserts the recorded brief request and the saved Session

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - Grill progress (`grill/grill.json`) holds only `{stage, sdkSessionId}`. Ticket 05 adds `ideaProgress`, `rounds` and `sideQuestions`; give them zod defaults so files written now still parse.
  - `SessionService` (`server/sessions/service.ts`) takes one `CommandHandler`; only Grill's `start` exists. Ticket 05 routes shared and Grill commands. Busy and error live in memory, so a restart mid-brief comes back with Grill null and the page sends `start` again. `start` does nothing once Grill progress exists, so a second tab or a Retry racing the first start is harmless.
  - No abort signal is wired yet. `callStep` won't retry once a signal is aborted, but no command creates one. Start over (16) and Delete (18) bring cancellation.
  - The step caller is in `server/claude/stepCaller.ts`. It has no fresh-conversation prefix yet, because `brief` never takes one; the first step that resumes a conversation after Start over or Restore adds it. The retry resumes the conversation the failed attempt started and resends the step prompt.
  - A brief that fails twice stores no conversation id, so Retry starts a fresh conversation rather than resuming one full of rejected replies. This departs from guide §3.2's "store it after every call"; the failed transcript is left behind.
  - Deviation from guide §3.6: the brief has a soft check, because a source or glossary location that still names no Document after normalisation earns one retry, then is accepted. It costs one extra brief call only when Claude cites a file the Session doesn't have.
  - The brief prompt lists Documents as `- <name>: <path>`. Tickets 12/13 should switch to the §3.3 format (`text <extractedPath>; PDF <pdfExportPath> (open it only for…)`) once converted files exist.
  - The `start` handler writes `session.json` and then `grill.json`. A crash between the two leaves a Briefing with Grill null, and the next start writes the Briefing again.
  - The safe renderer is `shared/lessonMarkup.ts`, with inline mode only. Learn (19) adds block mode: paragraphs, `- ` lists and `$$…$$`. KaTeX is pinned to 0.19.0, because 0.18.11 is deprecated upstream for shipping breaking changes. Crossed markers such as `**a *b** c*` produce mis-nested (still escaped) tags.
  - `GLOSSARY.md` format: `# Session glossary`, then `**Term**:` / definition / `_Source_: file, page N` per term, or "No terms yet."
  - The BriefingScreen is read-only. `SessionTopBar` has only "← Grill" and the title with its Directions tooltip; the other buttons come with their tickets. Source labels are plain text until the SourceViewer (06).
  - Checked by running the app (`--dev --fake-claude`): create → Session page → Briefing with summary, 5 Key ideas with source labels, glossary, and the first-use glossary underline.
  - Test harness: `postSession` and `whenIdle` live in `testApp.ts`, and scripted replies may return promises. `briefing.test.ts` shows how to use a gated reply to watch a command while it is running.
