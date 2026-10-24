# Spike findings (ticket 01, slice 0)

Run on 2026-10-24 with `npm run spike` in `spike/` (the script is `spike/spike.ts`; its last report is written to `spike/work/report.json`, which is gitignored). Agent SDK 0.3.307, model `claude-sonnet-5-5`, guide §3.2 options with the §3.4 Grill instructions appended, on a one-page text PDF.

## Checks

| Check | Result | Detail |
|---|---|---|
| `apiKeySource` is `none` | pass | No `ANTHROPIC_API_KEY` in the environment; subscription login used |
| `grilling` in the init `skills` list | pass | Bare `grilling`, `teach`, `wait-what`, `domain-modeling` all listed next to their `mattpocock-skills:` duplicates |
| Structured output validates against zod | pass | `subtype: success`, `structured_output` parsed by `factsSchema` |
| Second process resumes by id | pass | Child process given only the id; same `session_id` returned; recalled the second fact word for word without re-reading |
| `$schema` must be removed (guide gotcha) | confirmed | Keeping it fails the CLI at start: `--json-schema is not a valid JSON Schema: no schema with key or ref "https://json-schema.org/draft/2020-12/schema"` |

## Timings

Two runs:

- First call (read the PDF, structured reply): 10.1 s and 13.2 s
- Resume call in a second process: 4.9 s and 6.1 s

## Differences from the guide

1. **`tools: ["Read"]` doesn't remove MCP tools.** The init `tools` list was `Read`, `StructuredOutput`, and every MCP tool from the user's setup: 33 in all, 8 from the Claude Docs connector and 25 from Playwright. `permissionMode: "dontAsk"` with `allowedTools: ["Read"]` should deny them, but they're still offered to the model, so the run was not "Read tool only". Adding `strictMcpConfig: true` leaves `tools` as `["Read"]`. `npm run spike:tools` reproduces this: it reads the init message and aborts before the model is called. **Proposal:** add `strictMcpConfig: true` to the runner options in ticket 02.
2. **The init `skills` list ignores the `skills` option.** All 78 discovered skills are listed, not just the three passed. The SDK docs say the option hides unlisted skills from the model's listing, so the init list can't show whether the filter works. The `grilling` check proves the bare-named install is found; it doesn't prove the filter. Not verified further. The list also holds the user's own unrelated bare `grill-me` skill.
3. **Listing `wait-what` in `skills` is accepted.** §3.1 says skills with `disable-model-invocation: true` "can't be listed", but §3.2 lists `wait-what` for both Modes. Passing it caused no error or warning. Whether `/wait-what` runs as a prompt prefix wasn't tested here (ticket 11, Simplify).
4. **The SDK runs its own bundled CLI.** Init reports `claude_code_version` 2.1.307, while the installed Claude Code is 2.1.310. The installed CLI's version doesn't matter to the app; the SDK pin does.

## Runtime skills

`grilling`, `teach`, `wait-what` and `domain-modeling` (with their sibling files, including `agents/openai.yaml`) were copied from mattpocock-skills plugin 1.3.1 into `guidance/skills/`, and from there into `~/.claude/skills/<name>/`. None of the four existed there before.
