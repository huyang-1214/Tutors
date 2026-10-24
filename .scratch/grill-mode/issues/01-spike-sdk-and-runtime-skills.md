# 01: Spike: SDK on this machine and install the runtime skills

**What to build:** Prove the Claude integration the whole app rests on works on this laptop before anything is built on it. Copy the four runtime skills into the repo and install them globally (ADR 0003), then run one throwaway script that calls the Agent SDK with the guide's options (guidance/03-CLAUDE-INTEGRATION.md §3.2) on a small PDF. Spec: `.scratch/grill-mode/spec.md` (build-plan slice 0).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `grilling`, `teach`, `wait-what` and `domain-modeling` (each folder with its sibling files) are copied from mattpocock-skills plugin 1.3.1 into `guidance/skills/`, and installed from there into the user's global skills folder under their bare names
- [ ] The spike script uses Agent SDK 0.3.307 with the guide's options (Read tool only, user setting sources, bare skill names, JSON-schema output format, `$schema` removed from the generated schema)
- [ ] The init message reports API key source `none` (subscription login)
- [ ] `grilling` appears in the init message's skills list
- [ ] The result carries structured output that validates against a small zod schema
- [ ] A second process resumes the same Claude conversation by its id and gets a coherent reply
- [ ] Findings (pass/fail per check, timings, any option that behaved differently from the guide) are recorded in a short note next to the spec; any deviation is raised with the user before ticket 02
