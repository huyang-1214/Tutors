# 02: Scaffold: an app that starts

**What to build:** The skeleton every later ticket builds on: one `codes` package with the guide's tooling, a Hono server on 127.0.0.1:4317 serving the built React app, Vite dev with the API proxy, double-click start, the ClaudeRunner seam with real (SDK) and scripted adapters, fake-Claude mode, and the in-process API test harness. Spec: `.scratch/grill-mode/spec.md` (slice 1); stack and scripts per guidance/02-ARCHITECTURE.md §2.1–2.2.

**Blocked by:** 01 (Spike)

**Status:** ready-for-agent

- [x] Double-clicking the start file installs dependencies if missing, builds, starts the server and opens the browser on a page titled for Learn & Grill with the left bar ("Tutors", "🔥 Grill", dark-mode toggle, disabled "⚙️ Settings"); no "📘 Learn" button
- [x] `npm run dev`, `dev:fake`, `test`, `test:live`, `lint`, `format`, `typecheck` exist and pass on the empty app; versions pinned per spec (SDK 0.3.307, TypeScript 6.0.x, Vite 8, Vitest 5, ESLint 10, Hono 4, React 19, zod 4, current `@hono/node-server` 2.x)
- [x] tsconfig and ESLint rules match the guide
- [x] The server binds to 127.0.0.1 only and prints a helpful message when the port is in use
- [x] Shared schemas module exists with the JSON-schema helper that strips `$schema`
- [x] ClaudeRunner seam: SDK adapter wired to the spike's verified options; scripted adapter records every request (with step and typed context) and returns scripted output and `scripted-conversation-N` ids
- [x] Test harness can build the app in-process on temp folders with the scripted runner and fake Office exporter, and supports restart on the same folders
- [x] Default Sessions folder, settings file and conversion cache are gitignored

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - The SDK adapter adds `strictMcpConfig: true` to the guide's options (spike finding 1); `npm run test:live` passes against the real SDK (PDF read, schema reply, resume).
  - Step contexts live in `server/claude/runner.ts` (`stepContextSchemas`); only `brief` exists so far, with `{directions, documents: [{name}]}`. Ticket 04 can widen it.
  - `main.ts` wires the fake Office exporter until ticket 13 brings the PowerShell adapter; nothing exports PDFs yet.
  - `dev` / `dev:fake` run `concurrently --raw`: without it, `tsx watch` never started the server under `concurrently` here.
  - `vite.config.ts` imports `shared/ports.ts` with its extension (Vite's config loader warns otherwise), hence `allowImportingTsExtensions`.
  - Port-in-use and the left bar were checked by running the app (not on an agreed test seam); jsdom and Testing Library arrive with ticket 03's component tests.
  - The left bar's toggle needed the dark-mode hook, so ticket 15's dark-mode line (storage key, window-event sync, CSS variables, light default) is already built; 15 only needs to check it. The Grill home shows ticket 14's hero heading and subtitle as the empty page.
  - The scripted runner records a request only once its context validates; a malformed context throws instead.
