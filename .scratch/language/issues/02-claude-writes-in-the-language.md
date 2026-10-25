# 02: Claude writes in the Language

**What to build:** With 中文 selected, every Claude call in both Modes carries the Language instruction, so Claude writes in Simplified Chinese from the next call on, even in a Claude conversation that started in English. With English, requests are byte-identical to today's. Spec: `.scratch/language/spec.md` (Implementation Decisions: Claude writes in the Language, including the instruction text to copy exactly).

**Blocked by:** 01 (the Language getter)

**Status:** ready-for-agent

- [ ] The Claude layer takes the Language getter; every step (brief, findSources, simplify, compact, all Grill steps, all Learn steps) sends the Mode's instructions plus, for Chinese only, a blank line and the Language instruction, copied exactly from the spec
- [ ] The Language is read when each call is made, so a switch between two calls changes only the next one; a running call is untouched
- [ ] The step request carries `language` beside `model`
- [ ] The real SDK runner passes the instructions through unchanged (it already appends them to the system prompt)
- [ ] API-seam tests: for each step kind, Chinese adds exactly the block and English adds nothing; compact and a resumed conversation carry it; switching between two calls
- [ ] Opt-in live test: a Briefing with Chinese selected contains Han characters in its summary and still matches the reply schema

## Comments
