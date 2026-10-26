# 04: The Question card for choice Questions

**What to build:** A choice Question shows its options as radio buttons (Single choice) or checkboxes (Multiple choice), with Submit, Hint and Give up. Once answered, each pick is marked right or wrong, the right options are marked, and the explanation and quote follow. An Open answer works as today. Spec: `.scratch/grill-formats/spec.md` (Question card).

**Blocked by:** 02 (the record and the answer command)

**Status:** ready-for-agent

- [x] Options are rendered through MathText, so `$…$` maths shows. Radio buttons for Single choice, checkboxes for Multiple choice, with a "Pick all that apply" note.
  - Submit is enabled once something is picked.
  - There is no busy wait for a choice Answer. A Hint still shows busy, as today.
- [x] After the Answer, or a Give up:
  - the picks are marked ✓ or ✗;
  - the right options are marked;
  - the Verdict, the explanation (the feedback, with Simplify) and the quote with its source link are shown, reusing the existing feedback component.
- [x] Reuse Learn's Quiz pieces where it's clean. Keep keyboard and screen-reader use: a fieldset with a legend, and labelled inputs.
- [x] Strings in both Languages.
- [x] Component tests for Single and Multiple, before and after answering, in English and Chinese. Plus an API round-trip test if the page wiring needs one.
- [x] Guide 04: the choice Question card, with exact English labels.
- [x] (Added scope) The Session view leaves out an open choice Question's `correctIndexes`, `explanation` and `quote`, keeping them once it is closed; with an API test.

## Comments

- 2026-10-26: Built.
  - **Hiding the answer** (added scope):
    - `grillAsShown(grill)` in `shared/grillLimits.ts` drops `correctIndexes`, `explanation` and `quote` from every open choice Question. `SessionService.view` (`server/sessions/service.ts`) applies it after the Language overlay, so every view (GET, command replies, the events stream, create and restore) goes without them. Prompts, `summary.md` and the rules still read the full records.
    - Schemas (`shared/schemas.ts`): the Question's fields are `questionFieldsSchema`, checked by `hasFormatParts`. `questionSchema` (stored records) is unchanged in what it accepts. A private `shownQuestionSchema` also takes an open choice Question without all three of those parts, and `sessionViewSchema.grill` uses it through `shownGrillProgressSchema`, so the web's parse of the view accepts it. The view's types are unchanged (`GrillProgress`, `Question`).
    - `ChoiceQuestion` still claims those parts are present; on the web, read them from `Question` as optional, not through `isChoiceQuestion`.
    - API tests in `server/api/choiceQuestions.test.ts` ("the Session view of a choice Question"): the open one has none of the three and the view parses with `sessionViewSchema`; answered and given-up ones keep them; picks are still checked against the hidden right options.
  - **The card** (`web/src/components/QuestionCard.tsx`): a choice Question is one whose view has `choices`. `ChoiceOptions` renders a `fieldset.question-choices` with legend `labels.questionFormatNames[format]` plus `grill.pickAllThatApply` for Multiple. Each option is a labelled radio or checkbox (name `<questionId>-options`) with MathText. Submit sends `{type:"answer", questionId, picked}` with the picks sorted. Hint and "I don't know" are as for an Open answer. Once closed, the inputs are locked with the picks ticked. A pick gets `✓`/`✗` (`role="img"`, named `grill.rightPick`/`grill.wrongPick`), and a right option gets the tag `grill.rightOption` ("Right answer"). The `<li>` uses Learn's `quiz-choice correct|wrong` classes and colours. Then `Feedback` and `LearnThis` as before.
  - **Decisions where the spec was silent:**
    - Learn's `Quiz.tsx` is untouched: its marks differ (no ✓/✗ or tag) and Learn is out of scope. Only its pick idiom and CSS classes are reused.
    - The ✓/✗ sit outside the `<label>`, so each input's name stays the option text.
    - A given-up choice Question shows "— I don't know —" above its options, as an Open answer does. An answered one shows no answer echo, because the ticked options are the Answer.
    - The legend names the format ("Single choice" / "Multiple choice · Pick all that apply"; 单选 / 多选 · 选出所有正确项).
  - **Strings** (`shared/strings/grill.ts`): `pickAllThatApply`, `rightPick`, `wrongPick`, `rightOption`, in both Languages.
  - **For ticket 05:** Summary and Translation read the stored records, so they are unaffected. A Translation overlay that adds `explanation` is still stripped from an open Question, because the strip runs after the overlay.
  - **Test note:** jsdom can't compute the accessible name of an option holding KaTeX maths. Query such options with `getByLabelText`, not `getByRole(..., {name})`.
