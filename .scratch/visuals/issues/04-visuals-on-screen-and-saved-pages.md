# 04: Visuals in LessonView and on saved Lesson pages

**What to build:** LessonView and the saved Lesson pages show each section's and the Example's Visual after its text, with its summary and citation, drawn by the renderer from 02. Spec: `.scratch/visuals/spec.md` (Solution; Modules: Visual renderer usage).

**Blocked by:** 02 (renderer)

**Status:** ready-for-agent

- [x] LessonView: a section's / the Example's Visual after its text, its summary, its source links (the existing source link component), in the current Language
- [x] Saved Lesson pages: the same, offline, with MathML maths and the saved pages' stylesheet; citations as on the rest of the page
- [x] Narrow windows and print as specified (checked with the stylesheet rules from 02)
- [x] Component tests (jsdom) in English and Chinese; a saved-page test with each kind

## Comments

- 2026-10-25: Built.
  - **LessonView** (`web/src/components/LessonView.tsx`): a private `LessonVisual({ session, visual })` component. It renders `renderVisual(visual, session.glossary, language)` (KaTeX HTML maths, the default) into `<div className="lesson-visual">` with `dangerouslySetInnerHTML`, memoised on the Visual, glossary and Language. The Language is `useLanguage()`'s, so "Show the numbers" and "Worked out from" follow the Settings at once. Under it is a `<div className="lesson-sources">` of `SourceLink`s for `visual.sources`. A section shows its Visual after its text and its own sources. The Example shows it after its text and its source, if it has one.
  - **Saved pages** (`server/learn/lessonDocuments.ts`): `renderLessonPage` adds `renderVisual(…, { maths: "mathml" })` and then `<p class="sources">` of `citationLink`s for the Visual's sources, in the same place as in LessonView. Pages in Chinese get the Chinese fixed text and citations, because `renderLearnFiles` already receives the overlaid Session and Learn progress. A Lesson with no Visual renders exactly as before.
  - **Decisions where the spec was silent**:
    - The order is the text, then the section's citations, then the Visual, then the Visual's own citations. Each block has its citations right under it, so the reader knows which of them back the Visual.
    - The Visual's citations sit close under the figure. The app has `.lesson-visual .visual { margin-bottom: 6px }`, and lesson.css has `.visual:has(+ .sources)` / `.visual + .sources`. Both stylesheets are otherwise as ticket 02 left them.
  - **Narrow windows and print**: checked in Chromium on scratch pages built from the real renderer and stylesheets. The page had a table 8 columns wide, a 21-point line chart, a bar chart and a 5-step looping diagram.
    - In the app's Learn grid (180 + 260 + 300 px of fixed columns) at a 1000px window, the centre is 245px wide. The table scrolls inside `.visual-scroll` (197px showing of 604px) and the page doesn't scroll sideways. The drawings scale to 197px.
    - At 1500px the drawings are 640px.
    - A saved page at 380px has no sideways page scroll, and the table scrolls in its wrapper.
    - In print, series, borders and the box fill go black or none, the wrapper overflows visibly, the figure has `break-inside: avoid`, and dashes are kept.
    - Dark mode in the app (`.app.dark`) and on saved pages (`prefers-color-scheme: dark`) takes the dark series colours.
  - **Tests**:
    - `web/src/components/LessonView.test.tsx` covers a section's table (headers, a numeric cell, a glossary term in a cell, the summary, its own citation after the section's, the figure after the text), the Example's chart (`img` named by the summary, the closed "Show the numbers" with its numbers, "Worked out from"), a diagram, no Visual, and Chinese.
    - "a Visual on a saved Lesson page" in `server/learn/lessonDocuments.test.ts` covers the placement and citations, each kind with MathML and no script, Chinese, an unchanged Lesson with no Visual, and lesson.css's scroll, scale and print rules.
  - Full `npm test` passed normally, with no `--maxWorkers` needed.
