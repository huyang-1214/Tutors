# 02: Choice Questions in the record and the Grill rules

**What to build:** A Question can be Single choice or Multiple choice. Answering one is checked by the app at once, with no Claude call: the Verdict comes from the scoring rule, the stored explanation and quote become its feedback, and the existing rules move each idea's Status and Level. Hint, Give up and Simplify work on choice Questions. Old Rounds load unchanged. Spec: `.scratch/grill-formats/spec.md` (Question record, Answer command, Scoring, Hints, Give up, Simplify).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Question schema:
  - `format` (absent means `open`).
  - For choice Questions: `choices` (3–5, in stored order), `correctIndexes`, `explanation`, `quote` with location.
  - A choice Answer is `picked` (indexes); the Open answer's text stays in `answer`.
  - Rounds saved before this load unchanged, with a test.
- [ ] The answer command takes the text for an Open answer or `picked` for a choice Question.
  - Single needs exactly one index, Multiple at least one, and every index must be valid.
  - A format mismatch, or a Question already closed, is refused as invalid Answers are today.
- [ ] Scoring (pure):
  - Single: correct or wrong.
  - Multiple: all right and none wrong is correct; some right and none wrong is partial; any wrong is wrong.
  - The Verdict applies to every idea on the Question.
  - Then `applyGrillEvent` runs as for a graded Answer: Hints turn a correct into partial, understood needs Level 3+, Final round pass and fail work as now.
- [ ] No Claude call for a choice Answer. The explanation becomes the feedback and the quote the quote. Grill still finishing writes the Summary as today.
- [ ] Give up on a choice Question makes no Claude call: every idea gets gave-up, and the feedback is the explanation. Hints use the existing step, at most three. Simplify works on the explanation.
- [ ] The app shuffles a choice Question's options when the Round is saved, seeded per Session, Round and Question (as `shuffleQuiz`), with `correctIndexes` remapped.
  - Give a helper that ticket 03 calls when saving a built Round.
  - Tests can build choice Questions directly into the record through a test helper until ticket 03 lands.
- [ ] Unit tests for scoring. API tests for:
  - each Verdict and its Status and Level effect;
  - a hinted correct counting as partial;
  - Give up;
  - Simplify;
  - a Final round with choice Questions;
  - invalid picks refused.
- [ ] Guides: 01 (Grill rules for choice Questions), 02 (Question shape, the answer command).

## Comments
