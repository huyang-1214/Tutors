# Learn & Grill

A local web app that helps you **fully understand documents**. Drop in your files, say what to focus on,
and Claude either **teaches** you their key ideas in short lessons (**Learn**) or **questions** you until
you understand them (**Grill**). It runs on your Claude Code subscription login, so it needs no API key.

![The Learn home](docs/screenshots/learn-home.png)

## How it works

1. **Create a Session.** Drop in your Documents (PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT, MD), name the
   Session and write your Directions: what to focus on, why, and how deep.
2. **Check the Briefing.** Claude reads the Documents and writes a plain-language summary, 5–12 Key ideas
   and a starting glossary. Reword, remove or add Key ideas before you start.
3. **Study in either Mode, or both.** Learn is the default. Both Modes share the Session's Documents,
   Key ideas and glossary, but each keeps its own progress and its own Claude conversation.
   There is no "end": leave whenever you like and carry on later.

![A Briefing](docs/screenshots/briefing.png)

## Learn

![A Lesson, with Ask Claude, Notes for Claude and the glossary beside it](docs/screenshots/lesson.png)

![A Lesson's Quiz, checked instantly](docs/screenshots/quiz.png)

- **One Lesson per Key idea**, written when you open it: why it matters, plain words, every term defined,
  a concrete example, maths shown properly, and a source cited for every section.
- **A Quiz after each Lesson**, checked instantly without calling Claude. Its choices are shuffled so their
  order gives nothing away.
- **Next lesson** picks the idea you're weakest on, using Grill's results if you've grilled.
- **Review lessons** connect the ideas once every Lesson is done. Finish them and Learn is finished.
- **Ask Claude** about the Documents at any time. You can work a helpful answer into the Lesson
  ("📘 Add to this lesson"), or save it as a Note for Claude.
- **Notes for Claude** are corrections or instructions that stick, for all Lessons or for one Key idea.
  **Regenerate lesson** writes a Lesson again from scratch with them.
- **Saved pages**: every Lesson is also a standalone HTML page that opens offline, plus two printable
  reference sheets: "Key ideas at a glance" and "How it all fits together".

## Grill

![A Grill Round with feedback](docs/screenshots/grill-round.png)

- **Rounds of up to 5 questions**, rising through four Levels: Warm-up, Explain, Apply and Grill.
  An idea counts as understood only when answered correctly at Apply or higher, without hints.
- **Up to 3 Hints per question**, or "I don't know" to see the explanation.
- **Feedback with exact quotes** from your Documents. Click a quote's location to see the page.
- **Final rounds** link several ideas together once every idea is understood.
- **📝 Summary**: your mistakes with corrections, takeaways and the full history, written when you finish
  or whenever you ask.

## Prerequisites

- Windows, with **Node 22+**.
- **Claude Code**, installed and logged in with a subscription.
- **Microsoft Word and PowerPoint**, to export DOCX and PPTX files to PDF so Claude can see their pictures
  and equations.
- **Poppler**, so Claude can read single PDF pages: `winget install oschwartz10612.Poppler`.
- **Four skills**: copy each folder in [`guidance/skills/`](guidance/skills/) to
  `%USERPROFILE%\.claude\skills\<name>\`.

## Running it

Double-click `codes\start.bat`. The first run installs dependencies; every run builds the app, starts it
and opens http://127.0.0.1:4317.

To try the screens without spending any Claude usage, run this, which uses a fake Claude:

```
cd codes
npm run dev:fake
```

Settings:

| Environment variable | Effect |
|---|---|
| `SESSIONS_DIR` | Use this Sessions folder only (the folder picker is locked) |
| `CACHE_DIR` | Where converted Documents are cached |

## Development

Run these from `codes/`:

| Command | Does |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, strict |
| `npm test` | Unit, API and component tests (Vitest) |
| `npm run test:live` | A few tests against real Claude (uses your subscription) |

CI (`.github/workflows/ci.yml`) runs `npm ci`, lint, typecheck, `npm test` and the production build on Windows for every push and pull request. The live tests stay opt-in and never run there.

Stack: TypeScript, Hono, React 19, Vite, zod, the Claude Agent SDK and KaTeX.

## Repository layout

| Path | What's there |
|---|---|
| [`codes/`](codes/) | The app: `server/`, `web/` and `shared/` |
| [`guidance/`](guidance/) | The full design: product rules, architecture, Claude prompts, UI, build plan |
| [`GLOSSARY.md`](GLOSSARY.md) | The domain words used in code and UI |
| [`docs/adr/`](docs/adr/) | Architecture decision records |
| [`.scratch/`](.scratch/) | Specs and tickets each Mode was built from |

## Your data

Sessions (your Documents, answers and lessons), `settings.json` and the conversion cache stay on your
computer and are gitignored. The server listens on 127.0.0.1 only and has no sign-in. It's built for one
person on one laptop.
