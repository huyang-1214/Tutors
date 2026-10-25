# 01: Spike: `/teach` on the real SDK

**What to build:** Prove that Learn's Claude integration works before anything is built on it. `/teach` has never been run live: the Grill spike only showed `teach` is installed under its bare name. Write `server/claude/learnInstructions.md` verbatim from guidance/03-CLAUDE-INTEGRATION.md §3.5, then run a throwaway script (or a first live test) against the real SDK with the app's Learn options (§3.2 with `mode: "learn"`, Learn's skills, `strictMcpConfig`, `high` effort) on a tiny PDF. Spec: `.scratch/learn-mode/spec.md` (Scope and sequencing, Further Notes).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `learnInstructions.md` is the guide's §3.5 text verbatim, loaded like `grillInstructions.md`
- [ ] A brief whose prompt starts with `/teach ` returns structured output that validates against the brief reply schema
- [ ] A lesson call resuming that conversation (guide §3.6 lesson prompt, a draft lesson reply schema with the quiz shape) returns schema-valid output
- [ ] A lesson call in a fresh conversation, with `/teach ` first and the fresh-conversation context after "\n\n", returns schema-valid output
- [ ] Recorded: whether teach tried to write files, search the web, run commands or question the learner about the mission (and what it did instead); timings per call; whether `/wait-what` still works in a Learn conversation; anything the instructions or options need changed
- [ ] The lesson call stays as an opt-in live test (`npm run test:live`)
- [ ] Findings are written to `.scratch/learn-mode/spike-findings.md`; any deviation is raised with the user before ticket 02
