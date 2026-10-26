# 02: The Visual renderer

**What to build:** One shared, pure renderer draws a Visual as HTML in a given Language. A table becomes an HTML table, with maths and glossary terms in its cells. A chart becomes an inline SVG with labelled axes, a legend and series told apart by dash and marker, plus a fold-out "Show the numbers" table. A diagram becomes an inline SVG of steps and arrows, optionally looping back. Every Visual gets its summary and its "Worked out from…" note. Spec: `.scratch/visuals/spec.md` (Rendering default; Modules: Visual renderer; settled Q10–Q13, Q15).

**Blocked by:** 01 (schema)

**Status:** ready-for-agent

- [x] `renderVisual(visual, glossary, language)` → HTML string; no scripts; `role="img"` and the summary as accessible label on SVGs; `<details>` for "Show the numbers"; cells through the existing markup renderer (maths as HTML in the app, MathML on saved pages, as the markup renderer's `maths` option does)
- [x] Chart drawing: scaled axes with ticks, labels with units, up to 4 series (line: dashes + markers; bar: grouped, patterned), legend when > 1 series; diagram: a chain of boxes with arrows, wrapping for narrow widths via `viewBox` scaling, a loop arrow when `loops`
- [x] Colours via theme variables / `currentColor`; legible in black and white
- [x] Styles in the app stylesheet and the saved pages' stylesheet: tables scroll sideways in a wrapper, SVGs scale to width, print rules
- [x] Strings ("Show the numbers", "Worked out from", legend/axis captions if any) in both Languages
- [x] Unit tests: each kind, two-series line chart with its details table, bar chart, diagram with/without loop, maths and glossary in cells, Chinese labels, no `<script>`

## Comments

- 2026-10-25: Built.
  - **API** (`shared/visualRenderer.ts`, pure): `renderVisual(visual: Visual, glossary: readonly GlossaryTerm[], language: Language, { maths }?: VisualOptions): string`.
    - `maths` is the markup renderer's option: `"html"` (default, the app) or `"mathml"` (the saved pages, as `lessonDocuments.ts`'s `renderers` do).
    - It renders the Visual and its captions, not its citations. Ticket 04 adds the source links after it (`citationLink` on saved pages, the existing source link component in LessonView).
  - **Output**: one `<figure class="visual visual-{kind}">`. Under the drawing is a `<figcaption>` holding `<p class="visual-summary">` and, when there is a `workedOutFrom`, `<p class="visual-worked-out">Worked out from: …</p>`. Both go through `renderMarkup`, so they can hold maths and glossary terms.
    - **Table**: `<div class="visual-scroll"><table>`. It has a `<thead>` of `<th scope="col">` and a `<tbody>` of `<td>`. A cell for which `isNumericCell` is true gets `class="number"` and is right-aligned. Headers and cells go through `renderMarkup` with the glossary, each cell on its own. So a term is marked at its first use in each cell, as each section's text marks its own.
    - **Chart**: `<svg class="visual-drawing" role="img" aria-label="{summary}" viewBox="0 0 640 H">`.
      - The y axis's label sits above the axis, horizontally, so long and Chinese labels fit. The x axis's label is centred below.
      - Y ticks are at round steps (1, 2, 2.5 or 5 × 10ⁿ). Bars always start from zero. A line chart's axis starts from zero when all its values are on one side of zero and the nearer end is within half of the other.
      - A line chart whose x values are all numbers places them by value. Otherwise they are evenly spaced, and bars sit at the middle of their bands.
      - X labels wrap to the space each value has, up to 3 lines. When they still don't fit (40 years, say), only every k-th label is shown.
      - Line series differ by dash (none, `8 4`, `2 3`, `10 3 2 3`) and marker (circle, square, triangle, diamond). Bars are grouped. The first series is solid and the others use `<pattern>`s (hatching, dots, cross-hatching), with ids `visual-{hash of the Visual}-pN`, so two charts on one page never share one.
      - When there is more than one series, an HTML `<ul class="visual-legend">` follows, each item with a small `aria-hidden` sample SVG. Then comes `<details class="visual-numbers"><summary>Show the numbers</summary>`, a table with the x label and series names as headers and a `<th scope="row">` per x value.
    - **Diagram**: the same kind of SVG. It is a chain of equal boxes, `g.visual-step` (label bold, note smaller, both wrapped by estimated text width; Han text breaks between any characters), with `g.visual-arrow` arrows between them.
      - Up to 4 steps sit in one row. 5–8 steps take two rows, and the second runs right to left under the first (a snake). With `loops`, `g.visual-arrow.visual-loop` goes back from the last step to the first.
      - The SVG scales to the width it has through `viewBox`; the layout doesn't change by width.
  - **Numbers**: chart values in the details table and the y ticks are formatted `en-US` with thousands commas (`1,628.89`), in both Languages. X values are shown as given (`2020`, not `2,020`). Claude's words are never changed.
  - **Colours**: everything is drawn in `currentColor`, with presentation attributes, so it is legible in black and white with no stylesheet. A series' colour comes from CSS: `.visual-s1` = `var(--accent)`, `.visual-s2..4` = `var(--visual-2..4)`. These are defined in `.app` / `.app.dark` (styles.css) and in `:root` and its dark media query (lesson.css). Print sets every series to black.
  - **Styles**: the same `.visual*` rules are in `web/src/styles.css` (after `.lesson-footer`) and `server/learn/lesson.css`. They cover the table borders and scroll wrapper, `.visual-drawing` (`width: 100%; max-width: 640px; height: auto`), muted ticks, the box fill, the legend, the details and the figcaption. The print rules add `break-inside: avoid`, a visible overflow, black borders and series, and no box fill. Class names all start with `visual-`, because the app already has a `.summary` class.
  - **Strings**: `stringsFor(language).learn.visual` = `{ showTheNumbers: "Show the numbers" / "显示数据", workedOutFrom: "Worked out from: " / "计算依据：" }`. There are no other captions: the axis labels and series names are Claude's.
  - **Decisions where the spec was silent**: the legend is HTML under the chart, not inside the SVG, so it wraps in narrow windows. The diagram doesn't number its steps; the arrows give the order. Text inside the SVGs is plain (escaped) rather than run through `renderMarkup`, because SVG can't hold KaTeX's HTML. Only table cells, the summary and `workedOutFrom` take maths and glossary terms.
  - **Known limits**:
    - SVG text shrinks with the drawing, so at phone widths (~360px) tick labels get small.
    - A glossary tooltip inside a table cell opens within the scroll wrapper, so near the table's bottom it scrolls the wrapper rather than overflowing it.
    - Checked by eye in Chromium: light, dark, print and 380px, through a scratch page using lesson.css.
  - **Tests**: `shared/visualRenderer.test.ts` (jsdom, 32 tests). It covers:
    - a table: numeric cells, scroll wrapper, maths and glossary in cells, MathML, escaping;
    - a two-series line chart: label, axes, ticks, dashes and markers, legend, the details table, thinning, Chinese;
    - a bar chart: grouping, from zero, patterns and their ids, a negative bar, wrapped labels;
    - a diagram: with and without a loop, wrapping, one or two rows, Chinese;
    - the "Worked out from" note in English and Chinese;
    - no script or `on*` attribute in any kind.
