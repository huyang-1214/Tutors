# 05: Translation keeps a Visual's numbers

**What to build:** Translating a Lesson translates its Visuals' words, meaning summaries, labels, step labels and notes, non-numeric cells and the "worked out from" note. A translation check rejects any change to a number. Spec: `.scratch/visuals/spec.md` (settled Q8; Modules: Translation).

**Blocked by:** 01 (schema and the translatable text shape)

**Status:** ready-for-agent

- [x] The translator sends a Lesson's Visual words and keeps its numbers; the structure check covers Visuals
- [x] A numbers check in the translation checks: every number in the original Visual unchanged and in place
- [x] Fake Claude's marker translation leaves numbers alone
- [x] Unit tests for the numbers check; an API-seam test translating a Lesson with a chart and a table, and a rejected reply that changed a number

## Comments

- 2026-10-25: Built.
  - **Sending**: nothing new was needed to send a Visual's words. `textOf("lesson", …)` already carries `visualTextSchema` (ticket 01), so the lesson piece's JSON has each Visual's summary, `workedOutFrom`, columns, rows, axis labels, x values, series names and steps. Kind, sources, chart kind, series values and loops stay on the original. The generic `structureProblem` walk already covers Visuals: the same fields, the same number of rows, cells, series and steps, and numeric x values unchanged.
  - **Numbers check** (`server/claude/translationChecks.ts`): `numbersProblem(original: Json, translated: Json): string | null`. It finds every `visual` field in the sent JSON, wherever it is. For each text inside it (with ids left out, like the other checks), the translated text must have the original's numbers (`numbersIn` from `shared/visualChecks.ts`) in any order, and no others. Problems: `<path> must keep the number <digits> exactly as it is.` and `<path> has a number the original hasn't: <digits>.`. Digits are canonical, e.g. `content.sections[0].visual.rows[1][1] must keep the number 1628.89 exactly as it is.`. The translator chains it after the maths check (`?? numbersProblem(sent, translated)`), so a changed number gets the usual one retry with the reason, and then the piece fails.
  - **Prompt**: a lesson piece with a Visual gets one more line: "Keep every number in a visual exactly as it is, in digits: translate only its words." Lessons without a Visual get the same prompt as before. `translationInstructions.md` is unchanged.
  - **Fake Claude** (`server/claude/fakeClaudeScript.ts`): its marker translation leaves a text that `isNumericCell` calls a number as it is, so a table cell "£1,628.89" is still "£1,628.89" in the overlay, not "[中文] £1,628.89". Other texts are marked as before.
  - **Decisions where the spec was silent**:
    - "In place" means in the same text: a number moved to another cell, or into the summary, is a change. Within one text the order may change, since Chinese word order can differ.
    - Only a Visual's texts are held to their numbers. The numbers in a Lesson's own text, Recap and Quiz are left to the translation, as before: "after 10 years" may still become "十年后" there.
    - Inside a Visual, a number written out in words ("十") counts as a number dropped, and a number added ("第 1 步" for "First step") counts as one the original hasn't.
    - Numeric cells are still sent to Claude, so rows keep their length for the structure check and the overlay. A cell's unit may be translated ("1,500 kg" → "1,500 千克"); its digits may not change.
  - **Tests**: "the numbers check" in `server/claude/translationChecks.test.ts`, and "a Lesson's Visuals" in `server/api/translateSession.test.ts`: a table and a line chart translated with their numbers kept, and a reply that rounded a cell sent back once with the reason. `studiedInEnglish(app, lesson?)` in `server/api/translationTestSupport.ts` now takes the Lesson reply to use. The test Visuals have `workedOutFrom`, so ticket 03's numbers rule passes them against the test app's fake document.
  - **Note**: on this machine the full `npm test` timed out a few slow API tests (5 s), different ones each run, on the `visuals` base too, while other worktrees were running. `npm test -- --maxWorkers=2` passes everything.
