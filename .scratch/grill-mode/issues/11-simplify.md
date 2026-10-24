# 11: Simplify ("Say that again, simpler")

**What to build:** "Say that again, simpler" on the Briefing summary, on feedback for a closed Question, and on Side question answers asks Claude (through the `wait-what` skill, which reads the Session glossary file) to restate the text for a newcomer; the simpler version shows under the original. Never offered on an open Question. Spec: `.scratch/grill-mode/spec.md` (slice 9); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (simplify), UI per 04-UI.md (SimplerText).

**Blocked by:** 06 (Answer, Verdict and feedback), 10 (Side questions and glossary editing)

**Status:** ready-for-agent

- [ ] `simplify` accepts the three targets (Briefing, feedback by Question id, Side question answer by index) and stores the simpler text on that target
- [ ] The prompt starts with `/wait-what ` exactly as the guide gives it
- [ ] UI shows the button, "⏳ Simplifying…", then "💬 <simpler>"
- [ ] Simplifying feedback of an open Question is rejected by the server (409) and never offered in the UI
- [ ] API-seam tests for each target and the open-Question rejection
