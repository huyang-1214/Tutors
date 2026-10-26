# 03: Claude writes Visuals

**What to build:** The lesson, review lesson and rewrite prompts tell Claude when and how to add a Visual. Replies are checked with ticket 01's checks: a Visual breaking the rules gets one fix request, and is then dropped while the Lesson is kept. Prompts that include a Lesson send its Visuals as data, while Ask Claude and Grill see only the summary. Fake Claude includes a table. Spec: `.scratch/visuals/spec.md` (Prompts, Fake Claude, Prompts that include a Lesson defaults; Modules: Learn tutor).

**Blocked by:** 01 (schema and checks)

**Status:** ready-for-agent

- [x] Prompt lines (new text, recorded in Comments) in the lesson, review lesson and rewrite prompts: only where it helps; at most one per section / Example; the three kinds and their limits; numbers only from the Documents or worked out with `workedOutFrom`; a one-sentence summary; sources
- [x] The checks run as a soft check given the cited Documents' extracted text (read from the Session folder); after the one retry, offending Visuals are dropped and the Lesson saved
- [x] Rewrite and "Lessons done so far" prompts carry Visuals as data; Ask Claude / Grill context uses the summary only
- [x] Fake Claude's Lesson reply has one table Visual in its first section with numbers from its fake document
- [x] API-seam tests: a valid Visual saved; an invalid one retried then dropped; the prompt lines; a rewrite keeping a Visual
- [x] Opt-in live test: a Lesson on a document with numbers returns a Visual that passes the checks

## Comments

- 2026-10-25: Built.
  - **Prompt lines** (`visualLines()` in `server/claude/learnTutor.ts`; the limits come from `shared/schemas.ts` and `visualWordLimits`). The lesson and review lesson prompts have them after their own rules and before the Regenerate line, the Notes and the glossary line. The rewrite prompt has them after "Write a new quiz…". The text:
    - `Visuals: give a section or the example a visual only where it makes the idea clearer than words can (a comparison, numbers that change or compare, a process or cycle), at most one each, shown after its text. Most sections need none.`
    - `- table: columns (2 to 8 header labels) and rows (1 to 20, one cell per column); a cell is short text (at most 20 words), a number, $…$ maths or a glossary term.`
    - `- chart: chartKind line (numbers that change) or bar (quantities compared); xLabel and yLabel say what is measured, with units (at most 10 words each); xValues (at most 40); series (1 to 4, each a name and one number per x value).`
    - `- diagram: steps in order (2 to 8, each a label of at most 6 words and an optional note of at most 15); loops: true when the last step leads back to the first. No branches.`
    - `Every number in a visual must be in a document it cites; for numbers you worked out from them, say how in workedOutFrom (e.g. "A = P(1 + r)^t, P = £1,000, r = 5%").`
    - `Give each visual a summary (one sentence of at most 40 words on what it shows) and its sources.`
    - The instruction files are unchanged. API tests use the lines from `lessonVisualLines` in `server/api/testApp.ts`. Change the two together.
  - **Checks and the drop** (`learnTutor.ts`):
    - Before each lesson, review lesson or rewrite call, `documentTextsOf(session, sessionFolder)` reads every Document's text into a `DocumentTexts`. That is its `extractedPath`, or for TXT/MD the copy itself (`path`). A PDF has no text. So does a file that is missing or lies outside the Session folder.
    - All Documents are read, not only the cited ones. The soft check runs synchronously on a reply whose citations aren't known until it comes back.
    - `softCheckReply` is the step's existing soft check `??` `lessonVisualsProblem(reply, documentTexts)`. The retry names only the first problem found, so a reply with uneven quiz choices and a bad Visual has its choices fixed and its Visual dropped.
    - `lessonWritten(reply, …)` runs `withoutBadVisuals` on the reply `callStep` returns, for all three steps.
  - **Lessons in prompts**:
    - The rewrite prompt already sends `JSON.stringify(lesson.content)`, so a Lesson's Visuals go as data with nothing new. A test checks this.
    - "Lessons done so far" lists ids and titles only, so it has no Visual to carry. Left as it is.
    - No Ask Claude or Grill prompt includes a Lesson, so there is no context to cut down to the summary. Nothing changed there.
    - Learn's Ask Claude runs in the conversation that wrote the Lesson, so Claude has seen the Visual's full data there, as it has seen the rest of the Lesson. Grill doesn't see Lessons at all.
  - **Fake Claude** (`fakeClaudeScript.ts`): the first section of its Lesson has a table ("Placeholder" / "Amount", rows 2, 3 and "Both together" 5) citing the idea's first source. **Deviation**: fake Claude reads no documents, so it can't take numbers from one. The table carries `workedOutFrom: "2 + 3 = 5, fake Claude's placeholder sum"` and so passes the numbers check on any Document. Without that, every fake Lesson would earn a retry and lose its table. The review lesson and the rewrite of a review have no Visual.
  - **Tests**: `server/api/lessonVisuals.test.ts` covers:
    - the prompt lines in all three steps;
    - a valid table plus a worked-out chart saved;
    - a chart with a number not in its Document, retried and then dropped, with the Lesson kept;
    - a Review lesson's long step label, retried and dropped;
    - fake Claude's table;
    - a rewrite that is sent the Visual and keeps it;
    - a rewrite whose broken table is retried and dropped.
    - The exact-prompt tests in `lesson.test.ts`, `reviewLessons.test.ts`, `addToLesson.test.ts` and `notes.test.ts` now include the lines.
    - Live (opt-in, not run here): "writes a Lesson on a document with numbers with a Visual that passes the checks" in `sdkRunner.live.test.ts`. It goes through `createLearnTutor().writeLesson` on an MD Document with an interest table.
  - **Later tickets should know**: a Visual citing only a PDF Document can't pass the numbers check unless it has `workedOutFrom`, because a PDF has no extracted text (ticket 01's rule: no text means no numbers). So Lessons on PDFs will lose numeric Visuals after the retry. The fix would be to extract text from PDFs, or to skip the rule for Documents with no text. That needs a decision; I didn't change it.
