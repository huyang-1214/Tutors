# 08: Reference sheets

**What to build:** Two printable pages built from the Lessons' `referenceEntries`:
- "Key ideas at a glance" (`learn/reference/key-ideas.html`), which exists once there is at least one idea Lesson.
- "How it all fits together" (`learn/reference/how-it-all-fits.html`), which exists once there is at least one Review lesson.

Both open offline, and the LearnScreen links to each only when it exists. Spec: `.scratch/learn-mode/spec.md` (slice 23; Saved files), UI per guidance/04-UI.md (LearnScreen left column links).

**Blocked by:** 04 (Saved Lesson pages)

**Status:** ready-for-agent

- [ ] `lessonDocuments` renders "Key ideas at a glance" from every idea Lesson's reference entries, in Briefing order, each linking to its lesson page
- [ ] It renders "How it all fits together" from Review lessons' reference entries (the review prompt's line for it lands in 09; the renderer is ready and tested here with fixtures)
- [ ] Both are printable (print styles in `lesson.css`), MathML maths, no scripts, re-rendered with the other Learn files; a sheet with no source content isn't written
- [ ] Lesson pages link to the sheets that exist
- [ ] LearnScreen left column links "📄 Reference sheet" and "🧩 How it all fits together" (new tab) only when the file exists
- [ ] Rendering tests and an API-seam test that the key-ideas sheet appears after the first Lesson and is served under the learn route's CSP
