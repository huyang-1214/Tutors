# 04: Saved Lesson pages

**What to build:** Every Lesson is also a standalone HTML page in `learn/lessons/`, sharing `learn/assets/lesson.css`, with maths as MathML and citations linking to the Document copies, opening offline and through the app under a no-script CSP. "Open as a page" opens it in a new tab. Spec: `.scratch/learn-mode/spec.md` (slice 19 saved part; Saved files; API contract: learn and docs routes); guidance/02-ARCHITECTURE.md §2.4–2.6.

**Blocked by:** 03 (First Lesson, in the page)

**Status:** ready-for-agent

- [x] `lessonMarkup` MathML output option (no KaTeX CSS or fonts needed); the in-page output is unchanged
- [x] `server/learn/lessonDocuments.ts` renders a lesson page: "Builds on:" links, title, why it matters, sections with citation links, example, recap, Quiz with `<details><summary>Show answer</summary>`; no scripts, no learner answers, no app buttons
- [x] Glossary tooltips work on saved pages through `lesson.css`
- [x] Citation links are relative: PDF export with `#page=N` when there is one, else extracted text, else the PDF/TXT/MD copy; never an original HTML, DOCX, PPTX or XLSX
- [x] The store re-renders every file under `learn/` (and copies `lesson.css`) whenever Learn progress or the Session record is written while Learn exists
- [x] `GET /api/sessions/:id/learn/<path>`: HTML/CSS only, guide CSP, `nosniff`, confined to `learn/`, 404 for removed Sessions
- [x] `GET /api/sessions/:id/docs/<path>`: confined to `docs/`, the documents route's content-type and `nosniff` rules
- [x] LessonView's "Open as a page" (new tab)
- [x] Tests: lesson-documents rendering (no script, link targets per Document type, Show answer), renderer MathML cases, API-seam tests for both routes (CSP, confinement, glossary edit re-renders the saved page)

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Renderer**:
    - `renderMarkup(text, glossary, { block?, maths?: "html" | "mathml" })`: `"mathml"` sets KaTeX's `output: "mathml"`, glossary-tooltip definitions included.
    - `escapeHtml` is now exported from `shared/lessonMarkup.ts` for plain text in saved pages.
    - Glossary tooltips mark a term's first use **within each piece of text** (each choice, each explanation), as in the app. So a term can carry a tooltip several times on one page.
  - **`server/learn/lessonDocuments.ts`** (pure):
    - `renderLearnFiles(session, learn)` returns a `Map` of `learn/`-relative path → content: `assets/lesson.css` plus `lessons/<fileName>` per Lesson. **Ticket 08 adds the reference sheets to that map.**
    - `renderLessonPage(session, learn, lesson)`. Its footer is `<session title> · Lesson N · Learn & Grill`; no app buttons, no learner answers. "Show answer" names the correct choice(s) in bold, then the explanation.
    - `citationLink(session, location)`:
      - PDF (copy or export) `#page=` page or slide, else the extracted text, else a TXT/MD copy;
      - a `<span>` (no link) for a Document the Session doesn't have;
      - each path segment URL-encoded, relative to `learn/lessons/`.
    - Review lesson pages (ticket 09) go through the same function. The "Connects: …" line and the `addedFromQuestion` pill aren't rendered on saved pages yet: tickets 09 and 13 add them.
  - **`server/learn/lesson.css`** is copied to `learn/assets/lesson.css` on every render:
    - Serif type at 42rem. Light by default, dark under `prefers-color-scheme`.
    - Glossary tooltips on `:hover`/`:focus`.
    - Print styles drop the backgrounds. Folded answers stay folded on paper: I tried CSS to print them open, but `details` hides its content regardless of `display`, so I dropped it.
  - **Store**:
    - `writeLearn` and `write` (when Learn exists) render every file under `learn/`, and remove any `learn/lessons/*` page no Lesson names. `copyIn` re-renders too.
    - `readLearnFile` accepts `.html`/`.css` only, confined to `learn/`, through `readLive`.
    - `readDocsFile` is confined to `docs/`: PDF → `application/pdf`; `.md`/`.txt` → plain text; anything else downloads. Both refuse with `DocumentNotFoundError` (404 "Document not found.").
    - **Ticket 10's `deleteLearnFolder` must remove the whole `learn/` folder**, since the store would otherwise re-render it on the next write while Learn exists.
  - **Routes**: `GET /api/sessions/:id/learn/:path{.+}` (CSP per guide, `nosniff`) and `GET /api/sessions/:id/docs/:path{.+}`. The documents route and this one share `documentHeaders`.
  - **Web**: `learnFilePath(sessionId, path)` in `api.ts` keeps each folder a path segment. The LessonView footer reads "Anything unclear? Ask Claude on the right. · Open as a page", which opens in a new tab.
  - **Tests**: `server/learn/lessonDocuments.test.ts` (12), `server/api/learnFiles.test.ts` (12), and MathML cases in `shared/lessonMarkup.test.ts`.
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders):
    - "Open as a page" opened the saved page in a new tab, with no console errors under the CSP.
    - The page shows MathML display maths, the "Builds on" link, folded "Show answer" and the light theme.
    - A citation link opened `docs/water.txt` through the docs route.

