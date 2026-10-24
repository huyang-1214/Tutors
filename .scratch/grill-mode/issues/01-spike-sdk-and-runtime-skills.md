# 01: Spike: SDK on this machine and install the runtime skills

**What to build:** Prove the Claude integration the whole app rests on works on this laptop before anything is built on it. Copy the four runtime skills into the repo and install them globally (ADR 0003), then run one throwaway script that calls the Agent SDK with the guide's options (guidance/03-CLAUDE-INTEGRATION.md §3.2) on a small PDF. Spec: `.scratch/grill-mode/spec.md` (build-plan slice 0).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] `grilling`, `teach`, `wait-what` and `domain-modeling` (each folder with its sibling files) are copied from mattpocock-skills plugin 1.3.1 into `guidance/skills/`, and installed from there into the user's global skills folder under their bare names
- [x] The spike script uses Agent SDK 0.3.307 with the guide's options (Read tool only, user setting sources, bare skill names, JSON-schema output format, `$schema` removed from the generated schema)
- [x] The init message reports API key source `none` (subscription login)
- [x] `grilling` appears in the init message's skills list
- [x] The result carries structured output that validates against a small zod schema
- [x] A second process resumes the same Claude conversation by its id and gets a coherent reply
- [x] Findings (pass/fail per check, timings, any option that behaved differently from the guide) are recorded in a short note next to the spec; any deviation is raised with the user before ticket 02

## Comments

- 2026-10-24: Spike passed every check; findings are in `../spike-findings.md`. Four deviations were raised with the user:
  1. MCP tools survive `tools: ["Read"]`, so "Read tool only" isn't met as the guide's options stand. Proposed fix: `strictMcpConfig: true` in ticket 02.
  2. The init skills list doesn't reflect the `skills` filter.
  3. Listing `wait-what` in `skills` is accepted, against §3.1.
  4. The SDK runs its bundled CLI 2.1.307.
