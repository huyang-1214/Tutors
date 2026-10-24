# Claude through the Agent SDK on the subscription login, not the Messages API

Every Claude call goes through `@anthropic-ai/claude-agent-sdk` using the learner's Claude Code login, so the app needs no API key and no billing setup, and it can load global skills from `~/.claude/skills`. The cost is that Claude Code must be installed and logged in on the machine, and the SDK's options are pinned to a verified version because newer ones may rename them. Setting `ANTHROPIC_API_KEY` would switch auth with no code change, which is the escape hatch if hosting is ever wanted.
