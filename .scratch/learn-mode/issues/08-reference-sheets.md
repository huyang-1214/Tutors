# 08: Reference sheets

**What to build:** Two printable pages built from the Lessons' `referenceEntries`:
- "Key ideas at a glance" (`learn/reference/key-ideas.html`), which exists once there is at least one idea Lesson.
- "How it all fits together" (`learn/reference/how-it-all-fits.html`), which exists once there is at least one Review lesson.

Both open offline, and the LearnScreen links to each only when it exists. Spec: `.scratch/learn-mode/spec.md` (slice 23; Saved files), UI per guidance/04-UI.md (LearnScreen left column links).

**Blocked by:** 04 (Saved Lesson pages)

**Status:** ready-for-agent

- [x] `lessonDocuments` renders "Key ideas at a glance" from every idea Lesson's reference entries, in Briefing order, each linking to its lesson page
- [x] It renders "How it all fits together" from Review lessons' reference entries (the review prompt's line for it lands in 09; the renderer is ready and tested here with fixtures)
- [x] Both are printable (print styles in `lesson.css`), MathML maths, no scripts, re-rendered with the other Learn files; a sheet with no source content isn't written
- [x] Lesson pages link to the sheets that exist
- [x] LearnScreen left column links "📄 Reference sheet" and "🧩 How it all fits together" (new tab) only when the file exists
- [x] Rendering tests and an API-seam test that the key-ideas sheet appears after the first Lesson and is served under the learn route's CSP

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Which sheets exist**:
    - `shared/lessonProgress.ts` has `referenceSheets` (each sheet's `path` in `learn/`, `title`, and the Lesson kind it is built `from`) and `writtenReferenceSheets(learn)`. A sheet exists once a Lesson of its kind does; server and web both use this.
    - The guide's "a sheet with no source content isn't written" is read as: no Lesson of that kind yet. A Lesson with no `referenceEntries` still gets its linked heading on the sheet.
  - **`lessonDocuments.ts`**:
    - `renderLearnFiles` adds the sheets.
    - `renderReferenceSheet(session, learn, sheet)`: each group is a section headed by a link to its Lesson's page, with the entries as a `<dl>` of label and text.
      - "Key ideas at a glance" follows Briefing order, headed by the idea's title.
      - "How it all fits together" follows the Review lessons in the order written, headed "Review lesson k: <title>". **Ticket 09** only needs to give Review lessons `referenceEntries`.
    - The page head moved into a private `page(title, kind, body)`, where `<main class="lesson|sheet">`. The renderers are in `renderers(session)`.
    - Lesson pages end with `<p class="sheets">Reference: …</p>` linking the sheets that exist.
  - **`lesson.css`**: `.sheet` shares `.lesson`'s column; `dl`/`dt`/`dd` styles; sections don't break across printed pages.
  - **Store**: `writeLearnFiles` removes stale pages in both `learn/lessons/` and `learn/reference/`.
  - **Web**: the LearnScreen's left column ends with `<p class="learn-sheets">`, holding "📄 Reference sheet" and "🧩 How it all fits together" as new-tab links, each shown once its sheet exists.
  - **Tests**: five more cases in `lessonDocuments.test.ts` and one in `learnFiles.test.ts`.
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders): "📄 Reference sheet" opened the sheet in a new tab, with the ideas in Briefing order, each linking to its Lesson. The print layout isn't checked: the browser tool can't print.
