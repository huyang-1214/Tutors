# 05: Choice Questions in the Summary and in Translation

**What to build:** The Summary (`summary.md` and the Summary screen) shows a choice Question's Answer as the option texts picked, and the mistakes list adds "Right answer:" with the right option texts. A Round's Translation includes each choice Question's options and explanation, with positions kept, so the picks show correctly in either Language. Spec: `.scratch/grill-formats/spec.md` (Summary, Translation).

**Blocked by:** 02 (the record)

**Status:** ready-for-agent

- [ ] `summary.md`:
  - the history and the mistakes show the picked option texts as "Your answer";
  - the mistakes add "Right answer:" with the right option texts;
  - an Open answer shows as today.
  - Strings in both Languages, rendered in the current Language's version of each option.
- [ ] The Summary screen shows the same.
- [ ] The Round's translatable text includes `choices` and `explanation`.
  - The translator sends `correctIndexes` beside the options so positions stay fixed, as it does for a Lesson's Quiz.
  - The structure check keeps the option count.
  - `picked`, `correctIndexes` and the quote stay on the original.
- [ ] Fake Claude's marker translation covers the options.
- [ ] API tests:
  - a Summary with a wrong Multiple choice Answer;
  - translating a Round with choice Questions, then switching Language: the picks still mark the same options;
  - a translation reply that reorders options is sent back once.
- [ ] Guide 02: the Round Piece's text.

## Comments
