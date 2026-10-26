# 01: The Visual schema and its checks

**What to build:** A Lesson section and the Example can hold an optional Visual: a table, a line or bar chart, or a diagram, each with a summary, sources and an optional "worked out from" note. Old Lessons load unchanged. A pure check module enforces the limits and the numbers rule: every number must come from the cited Documents unless the Visual says how it was worked out. Spec: `.scratch/visuals/spec.md` (Implementation Decisions: Shape, Numbers check, Labels; Modules: Visual schema, Visual checks).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] One `visualSchema` (discriminated union by `kind`) in the shared schemas, with the spec's shape and limits; lesson sections and the Example gain optional `visual`; the lesson / review / rewrite reply schemas accept it; old records load unchanged
- [ ] The Lesson's translatable text shape (Translation) includes the Visual's words, so the overlay and translation pieces carry them (ids/structure unchanged)
- [ ] Pure checks: shape limits beyond zod (row lengths equal to columns, series lengths equal to xValues), label word limits (shared word counter), summary one sentence; the numbers check against given Document texts (digits after removing thousands separators; trailing zeros; skipped with `workedOutFrom`)
- [ ] A helper that drops the offending Visuals from a reply, for the "one retry, then drop" rule (ticket 03 wires it)
- [ ] Unit tests for every rule above

## Comments
