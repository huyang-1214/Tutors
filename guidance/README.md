# Rebuild guide: Learn & Grill

These files describe **Learn & Grill**, a local web app that teaches you documents in short lessons (Learn) and questions you until you understand them (Grill), using Claude through your Claude Code login. They are enough to rebuild the same app from scratch, by hand or with Claude Code.

## Files

| File | Read it for |
|---|---|
| [01-PRODUCT.md](01-PRODUCT.md) | What the app does: glossary, decisions, every rule of Grill and Learn, Session management |
| [02-ARCHITECTURE.md](02-ARCHITECTURE.md) | Stack, folder tree, modules and seams, data on disk, HTTP API, commands, safety |
| [03-CLAUDE-INTEGRATION.md](03-CLAUDE-INTEGRATION.md) | Agent SDK options, skills, the two instruction files (verbatim), every prompt and reply schema |
| [04-UI.md](04-UI.md) | Routes, screens, components, exact labels |
| [05-BUILD-PLAN.md](05-BUILD-PLAN.md) | Build order in slices, test seams, gotchas, definition of done |
| [skills/](skills/) | Copies of the four global skills the app loads at runtime: `grilling`, `teach`, `wait-what`, `domain-modeling` |

## Prerequisites

- Windows laptop with **Microsoft Word and PowerPoint** (for DOCX/PPTX → PDF export).
- **Node 22+**.
- **Claude Code** installed and logged in (a subscription; no API key needed).
- The four skills installed: copy each folder in `skills/` to `%USERPROFILE%\.claude\skills\<name>\`.

## Building it with Claude Code

1. Make an empty repo with a `codes/` folder, and copy this guide into it (e.g. as `guide/`).
2. Start Claude Code in the repo and give it a prompt like:

   > Build the app described in `guide/`. Read README.md, then 01–05 in order. Put all code in `codes/`. Follow the slices in 05-BUILD-PLAN.md one at a time: for each, write tests at the seams in §5.2 first, then the code, then run `npm run lint && npm run typecheck && npm test`. Use the words in the 01-PRODUCT.md glossary in code and UI. Copy the instruction files and prompt lines in 03-CLAUDE-INTEGRATION.md exactly. Stop after each slice and show me what works.

3. Use `npm run dev:fake` to click through the UI without spending tokens, and `npm start` (or `start.bat`) for real use.

## Notes

- Versions that matter: `@anthropic-ai/claude-agent-sdk` **0.3.307** (the SDK options were checked on it), zod 4, React 19, Vite 8, Hono 4. Newer SDK versions may rename options; re-check §3.2 if so.
- Model and Effort are app-wide Settings, chosen on the Settings page from the Model list: the models your Claude login offers, fetched only when you press **Update models**. Before the first update the list is built in: Opus 5.5 (`claude-opus-5-5`) at Effort `high` (ADR 0010).
- Session data (`sessions/`), `settings.json` and `codes/cache/` hold your documents and answers: keep them out of git.
- This is a single-user, local tool. Hosting it or sharing it would need an API key and proper auth.
