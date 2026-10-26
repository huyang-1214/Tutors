# 02: Choice Questions in the record and the Grill rules

**What to build:** A Question can be Single choice or Multiple choice. Answering one is checked by the app at once, with no Claude call: the Verdict comes from the scoring rule, the stored explanation and quote become its feedback, and the existing rules move each idea's Status and Level. Hint, Give up and Simplify work on choice Questions. Old Rounds load unchanged. Spec: `.scratch/grill-formats/spec.md` (Question record, Answer command, Scoring, Hints, Give up, Simplify).

**Blocked by:** none

**Status:** ready-for-agent

- [x] Question schema:
  - `format` (absent means `open`).
  - For choice Questions: `choices` (3–5, in stored order), `correctIndexes`, `explanation`, `quote` with location.
  - A choice Answer is `picked` (indexes); the Open answer's text stays in `answer`.
  - Rounds saved before this load unchanged, with a test.
- [x] The answer command takes the text for an Open answer or `picked` for a choice Question.
  - Single needs exactly one index, Multiple at least one, and every index must be valid.
  - A format mismatch, or a Question already closed, is refused as invalid Answers are today.
- [x] Scoring (pure):
  - Single: correct or wrong.
  - Multiple: all right and none wrong is correct; some right and none wrong is partial; any wrong is wrong.
  - The Verdict applies to every idea on the Question.
  - Then `applyGrillEvent` runs as for a graded Answer: Hints turn a correct into partial, understood needs Level 3+, Final round pass and fail work as now.
- [x] No Claude call for a choice Answer. The explanation becomes the feedback and the quote the quote. Grill still finishing writes the Summary as today.
- [x] Give up on a choice Question makes no Claude call: every idea gets gave-up, and the feedback is the explanation. Hints use the existing step, at most three. Simplify works on the explanation.
- [x] The app shuffles a choice Question's options when the Round is saved, seeded per Session, Round and Question (as `shuffleQuiz`), with `correctIndexes` remapped.
  - Give a helper that ticket 03 calls when saving a built Round.
  - Tests can build choice Questions directly into the record through a test helper until ticket 03 lands.
- [x] Unit tests for scoring. API tests for:
  - each Verdict and its Status and Level effect;
  - a hinted correct counting as partial;
  - Give up;
  - Simplify;
  - a Final round with choice Questions;
  - invalid picks refused.
- [x] Guides: 01 (Grill rules for choice Questions), 02 (Question shape, the answer command).

## Comments

- 2026-10-26: Built.
  - **Schema** (`shared/schemas.ts`):
    - `questionFormatSchema` (`open | single | multiple`) / `type QuestionFormat`; on merging, 01's single definition is kept.
    - `questionSchema` gains `format?`, `choices?` (3–5, each min 1), `correctIndexes?` (≥1), `explanation?` (min 1) and `picked?` (≥1). A choice Question's quote is the existing `quote` field, written with the Question. The open Answer's text stays in `answer`.
    - A `.refine` holds the shape: an Open answer (format absent or `open`) has none of `choices`, `correctIndexes`, `explanation`, `picked`; a choice Question has `choices`, `correctIndexes`, `explanation` and `quote`, and every index in `correctIndexes` and `picked` is a valid option. It doesn't check that the indexes are distinct or the Multiple counts (≥2 right, ≥1 wrong): those are ticket 03's hard checks on Claude's reply.
    - The answer command is `{type:"answer", questionId, answer?: string, picked?: number[]}` (indexes nonnegative ints).
  - **Shared helpers** (`shared/grillLimits.ts`): `type ChoiceQuestion` (a Question with `format: "single"|"multiple"`, `choices`, `correctIndexes`, `explanation`, `quote` all present) and the guard `isChoiceQuestion(question)`. Use these in the web (ticket 04) and the Summary (05).
  - **Rules** (`server/grill/rules.ts`):
    - New event `{type:"choicesPicked", questionId, picked}`. It needs the Question open (`questionToAnswer`) and a choice Question. It dedupes and sorts the picks, then refuses (GrillRuleError, 409) any out-of-range index, no pick, or more than one pick on a Single choice. It closes the Question with `picked`, one Verdict per idea (all the same) and `feedback = explanation`, keeping `quote`. Then the usual `withQuestionClosed` moves Status and Level, and Final round pass and fail work as before.
    - `answerGraded` on a choice Question is refused.
    - `choiceVerdict({format, correctIndexes}, picked)` is the pure scoring rule.
    - `withChoicesShuffled(round, sessionId): Round` is **the helper ticket 03 calls** on the new Round before saving it. It shuffles each choice Question's options with a seed of `seedOf(\`${sessionId} ${question.id}\`)` (the id names the Round and Question), remaps `correctIndexes` (and `picked` if any), and leaves Open answers as they are.
  - **Shuffle** (`server/shuffle.ts`): `shuffleChoices(choices, seed) → {choices, moved}` and `seedOf(text)` (32-bit FNV-1a). Learn's `shuffleQuiz` now uses `shuffleChoices` with its old seed, so Quiz orders are unchanged.
  - **Commands** (`server/grill/grillCommands.ts`):
    - `answer` sends a choice Question to `checkPicks`, with no Claude call and no busy message, and an Open answer to `gradeAnswer` (as before).
    - Both refuse the other format's field with a 409: `answer` text on a choice Question, or `picked` on an Open answer.
    - Either way, Grill finishing writes the Summary as before.
    - `giveUp` on a choice Question makes no Claude call. It applies the existing `gaveUp` event with the stored explanation and quote.
    - Hint and Simplify are unchanged: Simplify restates `feedback`, which is the explanation.
  - **Decision, Translation:** the feedback a choice Question gets on closing is the original's explanation, kept on the Round's original in its own Language (`withExplanationAsFeedback` → `grillWithAdditionsIn(…, languageOf("round", round))`). So an earlier Translation of that Round counts as missing until it is translated again, as after Claude's feedback. Ticket 05 adds `explanation`/`choices` to `roundTextSchema`, and may then prefer the explanation as shown.
  - **Tests:**
    - `server/grill/rules.test.ts` covers scoring, choicesPicked closing, Status and Level, refusals, a Final round, and the shuffle.
    - `server/api/choiceQuestions.test.ts` covers each Verdict, understood at Apply, a hinted correct, invalid picks, Give up, Simplify, a Final round failed and passed (Summary written), and an old `grill.json` loading and still taking a written Answer.
    - Test helper `makeChoiceQuestion(app, sessionId, questionId, parts: ChoiceParts)` in `server/api/testApp.ts` turns a saved open Question into a choice Question with no shuffling.
  - **For later tickets:**
    - Until 05, `summary.md`'s and the Summary screen's Answer for a choice Question shows "not answered yet", because they read `answer`.
    - Until 03, `askedBeforeLines` shows a choice Answer as "I don't know".
    - The web (04) must hide `correctIndexes`, `explanation` and `quote` while a choice Question is open, because the view carries them. The busy echo now reads `command.answer` as optional.
    - Choice Answers never set busy.
