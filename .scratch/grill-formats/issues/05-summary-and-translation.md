# 05: Choice Questions in the Summary and in Translation

**What to build:** The Summary (`summary.md` and the Summary screen) shows a choice Question's Answer as the option texts picked, and the mistakes list adds "Right answer:" with the right option texts. A Round's Translation includes each choice Question's options and explanation, with positions kept, so the picks show correctly in either Language. Spec: `.scratch/grill-formats/spec.md` (Summary, Translation).

**Blocked by:** 02 (the record)

**Status:** ready-for-agent

- [x] `summary.md`:
  - the history and the mistakes show the picked option texts as "Your answer";
  - the mistakes add "Right answer:" with the right option texts;
  - an Open answer shows as today.
  - Strings in both Languages, rendered in the current Language's version of each option.
- [x] The Summary screen shows the same.
- [x] The Round's translatable text includes `choices` and `explanation`.
  - The translator sends `correctIndexes` beside the options so positions stay fixed, as it does for a Lesson's Quiz.
  - The structure check keeps the option count.
  - `picked`, `correctIndexes` and the quote stay on the original.
- [x] Fake Claude's marker translation covers the options.
- [x] API tests:
  - a Summary with a wrong Multiple choice Answer;
  - translating a Round with choice Questions, then switching Language: the picks still mark the same options;
  - a translation reply that reorders options is sent back once.
- [x] Guide 02: the Round Piece's text.

## Comments

- 2026-10-26: Built.
  - **Shared helper** (`shared/grillLimits.ts`): `optionsAt(question: ChoiceQuestion, indexes): string[]`, the option texts at those indexes in the options' order (the picks, or the right ones). Ticket 03's asked-before lines can use it for "the option texts picked".
  - **Strings**: `grill.optionSeparator` ("; " / "；"), `grill.rightAnswerLabel` ("Right answer: " / "正确答案："), `server.summary.rightAnswer` ("**Right answer:** …" / "**正确答案：** …").
  - **Summary** (`server/sessions/markdown.ts`, `web/src/screens/SummaryScreen.tsx`): a choice Answer is its picked option texts joined by `optionSeparator`, in the history and as "Your answer" in the mistakes. A mistake on a choice Question adds the right option texts, after "Your answer" and before the Correction (the explanation). A Give up still shows "— I don't know —", and an Open answer shows as before. Both are built from the overlay, so the options are in the shown Language. On screen the options go through MathText.
  - **Translation**:
    - `roundTextSchema` gains `choices?` and `explanation?`.
    - The translator (`round` in `server/claude/translator.ts`) sends `correctIndexes` beside each choice Question's `choices`, and adds the prompt line "Each question's correctIndexes say which of its choices are right: keep every choice in its place." only when the Round has a choice Question. So a Round of Open answers is sent exactly as before.
    - `translateRoundReplySchema` takes `correctIndexes?` on each Question. The reply is saved through `roundTextSchema.parse`, which drops it.
    - The existing `structureProblem` holds the option count and the indexes. A moved option comes back as "questions[0].correctIndexes[0] must stay 0 (got 1)." and a dropped one as "questions[0].choices has 3 items; the original has 4."
    - Fake Claude's marker translation needed no change, since it marks every text and leaves numbers alone.
  - **Decision where the spec was silent (closing a choice Question after a Translation):** `withExplanationAsFeedback` in `server/grill/grillCommands.ts` still keeps the feedback on the Round's original (ticket 02). It now also sets each existing Translation's feedback for that Question to that Translation's own explanation. A choice Answer or Give up in the Translation's Language therefore shows the translated explanation at once, and the Round stays translated with no new call, instead of counting as missing. A Translation that has no explanation for the Question (none exist yet) still counts as missing, as before.
  - **With ticket 04's `grillAsShown`:** it runs after the Language overlay, so an open choice Question's translated explanation, right options and quote stay out of the view too. The test "stays translated when…" checks this. The Summary screen reads `correctIndexes` only under a mistake, and a mistake is always a closed Question.
  - **Not changed:** switching Language doesn't re-render `summary.md` on its own. That is existing behaviour, and the file follows the next Grill write.
  - **Tests:**
    - `server/api/choiceQuestions.test.ts` ("the Summary of choice Questions");
    - `server/api/translateSession.test.ts` ("a Round of choice Questions": what is sent, the overlay and saved Translation, `summary.md` in Chinese, switching back, answering after a Translation, and a moved or dropped option sent back once);
    - `web/src/screens/SummaryScreen.test.tsx` ("a choice Question in the Summary", English and Chinese).
  - **Guides:** 02 (RoundText, `correctIndexes` sent beside the choices, feedback on closing) and 04 (the Summary sections' choice Answer and "Right answer: ").
