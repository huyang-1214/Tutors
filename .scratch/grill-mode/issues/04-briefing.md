# 04: Briefing written by Claude

**What to build:** After Start, the Session page shows "Reading documents…" and then a read-only Briefing: Claude's plain summary, 5–12 Key ideas with sources, and the starting Session glossary. This brings in the per-Session command queue with live updates, the Grill Tutor's shared step caller, and the safe renderer every Claude text goes through. Spec: `.scratch/grill-mode/spec.md` (slice 2, second half); prompts and instructions per guidance/03-CLAUDE-INTEGRATION.md §3.3, §3.4, §3.6 (brief), UI per 04-UI.md (BriefingScreen, MathText).

**Blocked by:** 03 (Create a Session)

**Status:** ready-for-agent

- [ ] Creating a Session starts Grill's `start` command in the background; the page shows the busy message with the expected wait, then the Briefing, updated live over the Session events stream
- [ ] SessionService runs commands for one Session strictly in order and publishes every new view to subscribers
- [ ] The Grill instruction file is copied verbatim from the guide and appended to the system prompt; the brief prompt matches the guide
- [ ] Step caller: schema validation, hard and soft checks, one automatic retry with the rejection appended, location normalisation to the Session's own file names, new glossary terms merged case-insensitively; the returned Claude conversation id is stored on Grill progress (stage `briefing`)
- [ ] Key ideas get ids `i1…` in order; the Session glossary file is rendered in the Session folder on every write
- [ ] Safe renderer escapes everything first, then renders inline maths, `**bold**`, `*italic*`, and glossary tooltips on first use; "$5 and $10" stays text; renderer has its own table-driven tests
- [ ] A failed brief shows "Claude couldn't read the documents: <msg>" with Retry
- [ ] API-seam test drives create → Briefing with the scripted runner and asserts the recorded brief request and the saved Session
