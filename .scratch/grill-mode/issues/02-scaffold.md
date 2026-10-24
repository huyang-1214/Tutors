# 02: Scaffold: an app that starts

**What to build:** The skeleton every later ticket builds on: one `codes` package with the guide's tooling, a Hono server on 127.0.0.1:4317 serving the built React app, Vite dev with the API proxy, double-click start, the ClaudeRunner seam with real (SDK) and scripted adapters, fake-Claude mode, and the in-process API test harness. Spec: `.scratch/grill-mode/spec.md` (slice 1); stack and scripts per guidance/02-ARCHITECTURE.md §2.1–2.2.

**Blocked by:** 01 (Spike)

**Status:** ready-for-agent

- [ ] Double-clicking the start file installs dependencies if missing, builds, starts the server and opens the browser on a page titled for Learn & Grill with the left bar ("Tutors", "🔥 Grill", dark-mode toggle, disabled "⚙️ Settings"); no "📘 Learn" button
- [ ] `npm run dev`, `dev:fake`, `test`, `test:live`, `lint`, `format`, `typecheck` exist and pass on the empty app; versions pinned per spec (SDK 0.3.307, TypeScript 6.0.x, Vite 8, Vitest 5, ESLint 10, Hono 4, React 19, zod 4, current `@hono/node-server` 2.x)
- [ ] tsconfig and ESLint rules match the guide
- [ ] The server binds to 127.0.0.1 only and prints a helpful message when the port is in use
- [ ] Shared schemas module exists with the JSON-schema helper that strips `$schema`
- [ ] ClaudeRunner seam: SDK adapter wired to the spike's verified options; scripted adapter records every request (with step and typed context) and returns scripted output and `scripted-conversation-N` ids
- [ ] Test harness can build the app in-process on temp folders with the scripted runner and fake Office exporter, and supports restart on the same folders
- [ ] Default Sessions folder, settings file and conversion cache are gitignored
