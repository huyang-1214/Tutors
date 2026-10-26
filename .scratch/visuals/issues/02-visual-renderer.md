# 02: The Visual renderer

**What to build:** One shared, pure renderer draws a Visual as HTML in a given Language. A table becomes an HTML table, with maths and glossary terms in its cells. A chart becomes an inline SVG with labelled axes, a legend and series told apart by dash and marker, plus a fold-out "Show the numbers" table. A diagram becomes an inline SVG of steps and arrows, optionally looping back. Every Visual gets its summary and its "Worked out from…" note. Spec: `.scratch/visuals/spec.md` (Rendering default; Modules: Visual renderer; settled Q10–Q13, Q15).

**Blocked by:** 01 (schema)

**Status:** ready-for-agent

- [ ] `renderVisual(visual, glossary, language)` → HTML string; no scripts; `role="img"` and the summary as accessible label on SVGs; `<details>` for "Show the numbers"; cells through the existing markup renderer (maths as HTML in the app, MathML on saved pages, as the markup renderer's `maths` option does)
- [ ] Chart drawing: scaled axes with ticks, labels with units, up to 4 series (line: dashes + markers; bar: grouped, patterned), legend when > 1 series; diagram: a chain of boxes with arrows, wrapping for narrow widths via `viewBox` scaling, a loop arrow when `loops`
- [ ] Colours via theme variables / `currentColor`; legible in black and white
- [ ] Styles in the app stylesheet and the saved pages' stylesheet: tables scroll sideways in a wrapper, SVGs scale to width, print rules
- [ ] Strings ("Show the numbers", "Worked out from", legend/axis captions if any) in both Languages
- [ ] Unit tests: each kind, two-series line chart with its details table, bar chart, diagram with/without loop, maths and glossary in cells, Chinese labels, no `<script>`

## Comments
