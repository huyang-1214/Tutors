# 04: Saved Lesson pages

**What to build:** Every Lesson is also a standalone HTML page in `learn/lessons/`, sharing `learn/assets/lesson.css`, with maths as MathML and citations linking to the Document copies, opening offline and through the app under a no-script CSP. "Open as a page" opens it in a new tab. Spec: `.scratch/learn-mode/spec.md` (slice 19 saved part; Saved files; API contract: learn and docs routes); guidance/02-ARCHITECTURE.md §2.4–2.6.

**Blocked by:** 03 (First Lesson, in the page)

**Status:** ready-for-agent

- [ ] `lessonMarkup` MathML output option (no KaTeX CSS or fonts needed); the in-page output is unchanged
- [ ] `server/learn/lessonDocuments.ts` renders a lesson page: "Builds on:" links, title, why it matters, sections with citation links, example, recap, Quiz with `<details><summary>Show answer</summary>`; no scripts, no learner answers, no app buttons
- [ ] Glossary tooltips work on saved pages through `lesson.css`
- [ ] Citation links are relative: PDF export with `#page=N` when there is one, else extracted text, else the PDF/TXT/MD copy; never an original HTML, DOCX, PPTX or XLSX
- [ ] The store re-renders every file under `learn/` (and copies `lesson.css`) whenever Learn progress or the Session record is written while Learn exists
- [ ] `GET /api/sessions/:id/learn/<path>`: HTML/CSS only, guide CSP, `nosniff`, confined to `learn/`, 404 for removed Sessions
- [ ] `GET /api/sessions/:id/docs/<path>`: confined to `docs/`, the documents route's content-type and `nosniff` rules
- [ ] LessonView's "Open as a page" (new tab)
- [ ] Tests: lesson-documents rendering (no script, link targets per Document type, Show answer), renderer MathML cases, API-seam tests for both routes (CSP, confinement, glossary edit re-renders the saved page)
