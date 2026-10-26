# Spec: Visuals in Lessons (tables, charts, diagrams)

Status: ready-for-agent

Decision record: `docs/adr/0007-visuals-drawn-by-the-app-from-data.md`. Builds on `master` (Language, Translation).

## Problem Statement

A Lesson can only hold paragraphs, bullet lists and maths. Ideas that are clearest as a picture — a comparison, numbers that change over time, a process or cycle — have to be described in words, which makes them slower to grasp: "after ten years compound interest gives £1,628.89 against simple interest's £1,500, and the gap widens every year" is much clearer as a chart.

## Solution

Claude may add a **Visual** to a Lesson section or to the Example, only where it makes the idea clearer: a **table** (comparisons, facts side by side), a **line or bar chart** (numbers that change or compare), or a **diagram** (a chain of steps, optionally looping back for a cycle). Claude gives the data; the app draws it, in the app and on the saved offline pages, in both themes and both Languages. Every Visual carries a one-sentence summary and a citation; its numbers come only from the Documents or are worked out from them (and say so). Charts have a fold-out "Show the numbers" table.

## User Stories

1. As a learner, I want a comparison shown as a table, so that I can see the differences at a glance.
2. As a learner, I want numbers that change shown as a line chart, so that I can see the trend.
3. As a learner, I want quantities compared shown as a bar chart, so that I can see which is bigger.
4. As a learner, I want a process or cycle shown as a diagram of steps, so that I can follow the order.
5. As a learner, I want Visuals only where they help, so that Lessons don't fill up with decoration.
6. As a learner, I want at most one Visual per section, after its text, so that the Lesson stays readable.
7. As a learner, I want the Example able to carry a Visual too, so that a worked example can show its numbers.
8. As a learner, I want Review lessons to use Visuals too, so that comparisons between ideas can be tables.
9. As a learner, I want every number in a Visual to come from my Documents or be worked out from them, so that I can trust it.
10. As a learner, I want worked-out numbers labelled with how they were worked out, so that I know they aren't quoted.
11. As a learner, I want every Visual cited like the rest of the Lesson, so that I can check its source.
12. As a learner, I want a one-sentence summary under each Visual, so that I get the point even without studying it.
13. As a learner using a screen reader, I want that summary read out, so that Visuals don't shut me out.
14. As a learner, I want a chart's exact numbers in a fold-out table, so that I can read precise values.
15. As a learner, I want axes labelled with units and a legend when there are several lines, so that the chart makes sense on its own.
16. As a learner, I want Visuals to follow light and dark mode, so that they're comfortable to read.
17. As a learner, I want Visuals on the saved Lesson pages, working offline, so that the files I keep are complete.
18. As a learner, I want wide tables to scroll inside the Lesson and charts to shrink in narrow windows, so that nothing overflows.
19. As a learner, I want Visuals to print legibly in black and white, so that printed Lessons still work.
20. As a learner studying in Chinese, I want Visuals' words in Chinese and numbers unchanged, so that translation never alters data.
21. As a learner, I want a broken Visual dropped rather than the whole Lesson failing, so that I always get my Lesson.
22. As a learner, I want maths and glossary terms to work inside table cells, so that tables read like the rest of the Lesson.
23. As a learner, I want Ask Claude and Grill to know what a Visual showed, through its summary, so that follow-up questions make sense.
24. As a learner, I want my existing Lessons left as they are and "↻ Regenerate lesson" to add Visuals where they help, so that I choose when to update.

## Implementation Decisions

### Settled in the grilling

- Only where it helps; at most one per section and per Example, after its text. *(Q1, Q3)*
- Kinds: table; line or bar chart; diagram (a chain of 2–8 steps, optionally looping back; no branches). *(Q2, Q12)*
- Claude gives data, the app draws it; no Claude-written drawing code. *(Q4, ADR 0007)*
- Numbers only from the Documents or worked out from a formula in them, labelled "Worked out from …"; each Visual cited. *(Q5)*
- A one-sentence summary under each Visual; it is what Claude sees later. *(Q6)*
- In Lessons and Review lessons; not in Quizzes, Grill or reference sheets. *(Q7)*
- Translation changes words, never numbers; a translation check rejects changed numbers. *(Q8)*
- Existing Lessons unchanged; new Lessons and Regenerate (and Add to this lesson) may add Visuals. *(Q9)*
- Table: header row, ≤ 8 columns, ≤ 20 rows; cells short text, numbers, `$…$` maths, glossary terms. *(Q10)*
- Chart: line or bar; both axes labelled with units; ≤ 4 series of ≤ 40 points; a legend with more than one series; a fold-out "Show the numbers" table. *(Q11, Q13)*
- A Visual breaking the rules gets one fix request; if still wrong it is dropped and the Lesson kept. *(Q14)*
- Narrow windows: charts and diagrams scale, wide tables scroll sideways; print legibly in black and white (line styles and patterns, not colour alone). *(Q15)*

### Taken at a sensible default (change any of these)

- **Shape** (one zod schema, a discriminated union by `kind`):
  - common: `summary` (one sentence), `sources` (locations, ≥ 1), `workedOutFrom?` (text, e.g. "A = P(1 + r)^t, P = £1,000, r = 5%").
  - `table`: `columns` (2–8 header labels), `rows` (1–20 rows of cells, each row as long as `columns`).
  - `chart`: `chartKind` (`line` | `bar`), `xLabel`, `yLabel` (with units), `xValues` (labels or numbers, ≤ 40), `series` (1–4 of `{ name, values }`, each as long as `xValues`, numbers).
  - `diagram`: `steps` (2–8 of `{ label, note? }`), `loops` (boolean: last step back to the first).
- **Numbers check**: when a Visual has no `workedOutFrom`, every number in it (chart values, numeric cells) must appear in the text of a Document it cites (comparing digits after removing thousands separators; a value may be written with or without trailing zeros). With `workedOutFrom`, numbers are not matched but the note is required and shown. A Document's text is its extracted text, the file itself for TXT/MD, or for a PDF its text layer (read the first time a check needs it and cached by content; a Word or PowerPoint Document's PDF export is not read). When **every** Document a Visual cites has no text (a scanned or password-locked PDF, a missing file), its numbers are kept unchecked rather than failing; when any cited Document has text, each number must appear in one that has. Shape and label limits apply either way.
- **Labels**: diagram step labels ≤ 6 words, notes ≤ 15; table cells ≤ 20 words; summary one sentence (≤ 40 words). Counted with the shared word counter's rules, except that a Han character is half a word (so a Chinese step label may have 12 characters). Every source must be one of the Session's Documents.
- **Rendering**: one shared pure renderer turns a Visual into an HTML string (an HTML `<table>`, an inline `<svg>` with `role="img"` and the summary as its label, the "Show the numbers" as `<details>`), used by the app's LessonView and the saved Lesson pages alike, like the markup renderer. Colours come from theme variables (`currentColor` and CSS custom properties); series differ by dash pattern and marker as well as colour. No scripts.
- **Prompts**: the lesson, review lesson and rewrite prompts gain lines describing when and how to add a Visual (copied into the ticket's Comments); the instruction files sent verbatim stay unchanged.
- **Fake Claude**: its Lesson reply includes one table Visual in the first section (numbers from its fake document), so screens can be clicked through.
- **Prompts that include a Lesson** (rewrite, Lessons done so far) send Visuals as their data; Ask Claude and Grill see only the summary.

### Modules

- **Visual schema** in the shared schemas; lesson sections and the Example gain an optional `visual`; the Lesson reply schemas (lesson, review, rewrite) accept it; old Lessons load unchanged.
- **Visual checks** (pure): shape limits, labels, the numbers check against the cited Documents' text (a PDF's text layer included); used as a soft check with one retry, after which offending Visuals are dropped.
- **Visual renderer** (pure, shared): Visual → HTML string, in a Language (for "Show the numbers", "Worked out from"); used by LessonView and saved pages; styles in the app's stylesheet and the saved pages' stylesheet, with print rules.
- **Learn tutor**: prompt lines, the checks, the drop rule; Ask Claude/Grill context gets the summary.
- **Translation**: a Lesson's translatable text includes each Visual's words (summary, labels, cells that aren't numbers, step labels and notes, workedOutFrom); a translation check rejects any change to numbers.

## Testing Decisions

- Test behaviour at existing seams; no new seams.
- **Unit tests**: the Visual schema limits; the numbers check (found, not found, thousands separators, trailing zeros, workedOutFrom); the renderer (a table with maths and glossary in cells, a line chart with two series and its details table, a bar chart, a diagram with and without a loop; accessible labels; Chinese labels). Prior art: `lessonMarkup.test.ts`, `lessonDocuments.test.ts`.
- **API seam** (scripted runner): a Lesson whose reply has a valid Visual is saved with it and its saved page shows it; an invalid Visual gets one retry and is then dropped with the Lesson kept; the prompt lines; a rewrite keeping Visuals; translation keeping numbers and rejecting a changed one. Prior art: `lesson.test.ts`, `addToLesson.test.ts`, `translateSession.test.ts`.
- **Component tests** (jsdom): LessonView shows a table, a chart with its fold-out numbers, a diagram, the summary and the citation, in English and Chinese. Prior art: `LearnScreen.test.tsx`.
- **Live** (opt-in): a Lesson on a document with numbers returns a Visual that passes the checks.

## Out of Scope

- Free-form drawings, maps, pictures, branching diagrams, concept maps.
- Visuals in Quizzes, Grill Questions, feedback, Ask Claude answers or reference sheets.
- Interactive charts (hover, zoom).
- Adding Visuals to existing Lessons other than through Regenerate / Add to this lesson.
- Images from Documents.

## Further Notes

- The domain word **Visual** is in `GLOSSARY.md`.
