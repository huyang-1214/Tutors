# 05: Translation keeps a Visual's numbers

**What to build:** Translating a Lesson translates its Visuals' words, meaning summaries, labels, step labels and notes, non-numeric cells and the "worked out from" note. A translation check rejects any change to a number. Spec: `.scratch/visuals/spec.md` (settled Q8; Modules: Translation).

**Blocked by:** 01 (schema and the translatable text shape)

**Status:** ready-for-agent

- [ ] The translator sends a Lesson's Visual words and keeps its numbers; the structure check covers Visuals
- [ ] A numbers check in the translation checks: every number in the original Visual unchanged and in place
- [ ] Fake Claude's marker translation leaves numbers alone
- [ ] Unit tests for the numbers check; an API-seam test translating a Lesson with a chart and a table, and a rejected reply that changed a number

## Comments
