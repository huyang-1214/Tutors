# 05: Rewrites, additions and the learner's own edits

**What to build:** Content keeps the right version as the Session goes on. Rewrites write in the current Language and drop the other version. Text Claude adds later goes on the version being shown. The learner's own rewording of Key ideas and edits to glossary entries are recorded and never translated. Spec: `.scratch/translation/spec.md` (Records; settled decisions on rewrites and the learner's words).

**Blocked by:** 01 (records and module)

**Status:** ready-for-agent

- [ ] "↻ Regenerate lesson", "📘 Add to this lesson" and "📝 Summary so far" write in the current Language (`writtenIn`) and drop the piece's `translations`
- [ ] Later additions (a Hint, feedback, a simpler version, a new glossary entry) are stored on the piece's current-Language version when it has one, else on the original; a version lacking a field the original has counts as missing
- [ ] The Briefing edit marks reworded Key ideas `rewordedByYou`; the glossary edit marks `editedByYou`; both drop that entry's translations; the commands find an entry by the text the learner saw in any version
- [ ] API-seam tests for each rule, including editing a translated glossary term and an idea reworded after translation

## Comments
