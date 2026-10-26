# 02: The translate step

**What to build:** A Claude step that translates one piece into a Language and checks the result: same structure, quotes unchanged, maths unchanged, with one retry on a failed check. It runs on the Session's model outside both Modes' Claude conversations. Fake Claude "translates" with a visible marker. Spec: `.scratch/translation/spec.md` (The translate step and command; settled decisions on checks and fake Claude).

**Blocked by:** 01 (piece shapes and the Translations module)

**Status:** ready-for-agent

- [ ] Translation instructions (new, short, in the style of the existing instruction files; recorded in this ticket's Comments) plus the Language instruction for the target Language
- [ ] One prompt per piece kind: target Language, Directions, the translated glossary so far as term pairs, the piece's translatable text as JSON; reply schema of the same shape
- [ ] Checks: structure (ids, counts and order of sections, Quiz questions and choices, correct-answer positions, takeaway ideas), quotes unchanged, maths (`$…$`, `$$…$$`) unchanged; one retry with the reason, then the step fails for that piece
- [ ] No conversation: no resume, no conversation id saved; the Session's model; the request carries the target Language
- [ ] Fake Claude: prefixes "[中文] " / "[EN] " to each text, keeping quotes and maths, so the checks pass
- [ ] Unit tests for each check; scripted-runner tests for the prompt and a retry
- [ ] Opt-in live test: one Lesson translated into Chinese on real Claude passes the checks

## Comments
