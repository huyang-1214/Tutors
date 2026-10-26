# 03: Claude writes Visuals

**What to build:** The lesson, review lesson and rewrite prompts tell Claude when and how to add a Visual. Replies are checked with ticket 01's checks: a Visual breaking the rules gets one fix request, and is then dropped while the Lesson is kept. Prompts that include a Lesson send its Visuals as data, while Ask Claude and Grill see only the summary. Fake Claude includes a table. Spec: `.scratch/visuals/spec.md` (Prompts, Fake Claude, Prompts that include a Lesson defaults; Modules: Learn tutor).

**Blocked by:** 01 (schema and checks)

**Status:** ready-for-agent

- [ ] Prompt lines (new text, recorded in Comments) in the lesson, review lesson and rewrite prompts: only where it helps; at most one per section / Example; the three kinds and their limits; numbers only from the Documents or worked out with `workedOutFrom`; a one-sentence summary; sources
- [ ] The checks run as a soft check given the cited Documents' extracted text (read from the Session folder); after the one retry, offending Visuals are dropped and the Lesson saved
- [ ] Rewrite and "Lessons done so far" prompts carry Visuals as data; Ask Claude / Grill context uses the summary only
- [ ] Fake Claude's Lesson reply has one table Visual in its first section with numbers from its fake document
- [ ] API-seam tests: a valid Visual saved; an invalid one retried then dropped; the prompt lines; a rewrite keeping a Visual
- [ ] Opt-in live test: a Lesson on a document with numbers returns a Visual that passes the checks

## Comments
