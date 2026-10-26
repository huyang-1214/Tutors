# 01: The Visual schema and its checks

**What to build:** A Lesson section and the Example can hold an optional Visual: a table, a line or bar chart, or a diagram, each with a summary, sources and an optional "worked out from" note. Old Lessons load unchanged. A pure check module enforces the limits and the numbers rule: every number must come from the cited Documents unless the Visual says how it was worked out. Spec: `.scratch/visuals/spec.md` (Implementation Decisions: Shape, Numbers check, Labels; Modules: Visual schema, Visual checks).

**Blocked by:** none

**Status:** ready-for-agent

- [x] One `visualSchema` (discriminated union by `kind`) in the shared schemas, with the spec's shape and limits; lesson sections and the Example gain optional `visual`; the lesson / review / rewrite reply schemas accept it; old records load unchanged
- [x] The Lesson's translatable text shape (Translation) includes the Visual's words, so the overlay and translation pieces carry them (ids/structure unchanged)
- [x] Pure checks: shape limits beyond zod (row lengths equal to columns, series lengths equal to xValues), label word limits (shared word counter), summary one sentence; the numbers check against given Document texts (digits after removing thousands separators; trailing zeros; skipped with `workedOutFrom`)
- [x] A helper that drops the offending Visuals from a reply, for the "one retry, then drop" rule (ticket 03 wires it)
- [x] Unit tests for every rule above

## Comments

- 2026-10-25: Built.
  - **Schema** (`shared/schemas.ts`):
    - `visualSchema` is a `z.discriminatedUnion("kind", …)`, with `type Visual` and `type VisualKind`.
    - Every kind has `summary` (min 1), `sources` (`sourceLocationSchema[]`, min 1) and `workedOutFrom?` (min 1).
    - `table`: `columns: string[]` (2–8, each min 1) and `rows: string[][]` (1–20 rows of 1–8 cells). Cells are strings only, and may be empty. A number is written as text ("£1,628.89", "5%").
    - `chart`: `chartKind: "line" | "bar"`, `xLabel` and `yLabel` (min 1), `xValues: (string | number)[]` (1–40), `series: { name, values: number[] }[]` (1–4 series, 1–40 values each).
    - `diagram`: `steps: { label, note? }[]` (2–8) and `loops: boolean` (required).
    - The limits are exported for prompt lines: `maxTableColumns` 8, `maxTableRows` 20, `maxChartPoints` 40, `maxChartSeries` 4, `maxDiagramSteps` 8.
    - `lessonContentSchema`: each section and the `example` gain `visual: visualSchema.optional()`. Old Lessons parse unchanged, and a test covers this.
  - **Reply schemas** (`server/claude/replySchemas.ts`): `lessonReplySchema`'s sections and example gain `visual?`. `reviewLessonReplySchema`'s sections now extend `lessonReplySchema`'s section with `ideaIds`, so they get `visual?` too, and so do both rewrite schemas.
  - **JSON schema to Claude** (`shared/toClaudeJsonSchema.ts`): zod writes a discriminated union as `oneOf`. That is now rewritten to `anyOf`, which means the same here because `kind` tells the options apart. A test checks that no reply schema has `oneOf`.
  - **Translatable text** (`shared/schemas.ts`):
    - `visualTextSchema` / `type VisualText` is one object with every field optional except `summary`: `workedOutFrom`, `columns`, `rows`, `xLabel`, `yLabel`, `xValues`, `series: { name }[]`, `steps: { label, note? }[]`.
    - `lessonTextSchema`'s sections and example gain `visual: visualTextSchema.optional()`. So `textOf("lesson", …)`, the overlay, `hasVersionIn` and the translator's lesson piece carry a Visual's words with no other change.
    - Kind, sources, `chartKind`, series `values` and `loops` stay on the original.
    - Numeric `xValues` are in the text as numbers, so the existing structure check already keeps them fixed.
    - Numbers inside strings (cells, `workedOutFrom`) are still ticket 05's to check. `numbersIn` below is there for that.
  - **Checks** (`shared/visualChecks.ts`, pure; in `shared` so the renderer can use `isNumericCell`, e.g. to right-align numeric cells):
    - `type DocumentTexts = ReadonlyMap<string, string>`: each Document's extracted text, keyed by its Session name (a location's `file`, as `normaliseLocations` leaves it).
    - `visualProblem(visual: Visual, documentTexts: DocumentTexts): string | null` gives the first problem. It checks the summary, then the kind's shape and labels, then the numbers.
    - `lessonVisualsProblem(reply: VisualHolder, documentTexts): string | null` is the soft check, prefixed `section N's visual: …` or `the example's visual: …`. Wire it as `softCheckReply` (combined with `??` with the existing soft checks).
    - `withoutBadVisuals<R extends VisualHolder>(reply: R, documentTexts): R` removes the `visual` key from each section or example that still fails `visualProblem`, and leaves everything else as it was. Call it on the reply `callStep` returns, because after the retry a failing soft check is accepted.
    - `type VisualHolder = { sections: readonly { text: string; visual?: Visual }[]; example: { text: string; visual?: Visual } }`. Any Lesson reply or `LessonContent` fits.
    - `numbersIn(text: string): string[]` gives each number as canonical digits: NFKC first (full-width digits), commas grouping thousands removed (only `\d{1,3}(,\d{3})+`, so "12,34" is two numbers), no sign, trailing decimal zeros dropped, leading zeros dropped, ".5" read as "0.5".
    - `isNumericCell(cell: string): boolean` is true for a number with at most a sign, a currency symbol (£ $ € ¥) and one unit word or `%` ("£1,628.89", "5%", "1,500 kg", "100元", "20 years"). "Year 7", "10–20" and `$…$` maths are text.
    - `visualWordLimits` = `{ summary: 40, cell: 20, chartLabel: 10, stepLabel: 6, stepNote: 15 }`, counted with `countWords` (a Han character is a word).
    - The problem texts are English and addressed to Claude, like the other reply checks.
  - **Decisions where the spec was silent**:
    - Table headers have the 20-word cell limit. Chart `xLabel`, `yLabel`, string x values and series names have a 10-word limit.
    - "One sentence" means no `.`/`!`/`?` followed by whitespace and more text, no `。！？` followed by more text, and no line break inside. A decimal point ends no sentence.
    - The numbers rule matches series values and numeric cells only. Chart `xValues` place the points (years, steps), so they aren't matched. Numbers inside text cells, labels, summaries and diagrams aren't matched either.
    - A value may match a number in any Document the Visual cites. A cited Document with no text in the map counts as having no numbers.
      - **Changed by ticket 06** (2026-10-26): a Document whose text is missing from the map or only whitespace has no text. When every Document a Visual cites has no text (a scanned PDF), its numbers are kept unchecked. When any cited Document has text, a number must appear in one of those, as before. PDFs now have text (their text layer).
    - The sign is ignored ("comparing digits"). A decimal comma ("1.234,5") isn't understood.
    - Zod-level breaks (too many rows or series, a wrong kind) fail the whole reply as before, with the usual one retry. The SDK's structured output enforces those limits from the JSON schema. Only the beyond-zod rules go through the soft check and the drop.
  - **Tests**: `shared/visualSchema.test.ts`, `shared/visualChecks.test.ts`, the "a Lesson's Visuals" block in `shared/translations.test.ts`, and the Lesson replies in `server/claude/replySchemas.test.ts`.
