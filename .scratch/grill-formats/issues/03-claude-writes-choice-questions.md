# 03: Claude writes choice Questions

**What to build:** When a Round is built, each slot gets the formats it may take: the ticked formats, filtered by the format-per-Level rule. Claude picks a format per Question and, for choice Questions, writes the options, the right ones, an explanation and a quote. The reply is checked, gets one fix request naming every problem, and is saved with its options shuffled. Hints on a choice Question never name an option. Spec: `.scratch/grill-formats/spec.md` (Building a Round, Grill instructions, Hints, Fake Claude).

**Blocked by:** 01 (the Setting and the format-per-Level rule), 02 (the record, the shuffle helper)

**Status:** ready-for-agent

- [ ] The Grill tutor gets a getter for the ticked formats, read when each Round is built, wired in `createApp` the way the Learn tutor gets the Quiz length.
- [ ] Build-Round prompt:
  - each slot's allowed formats;
  - what each Level means as choices: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw;
  - plausible wrong options;
  - 3–5 options with the same number of words and about the same characters;
  - no clues in the wording;
  - Multiple choice has ≥2 right options and ≥1 wrong one;
  - an explanation and a quote for each choice Question.
  - The exact new lines are recorded in Comments and in guide 03.
- [ ] The instructions file gains the choice-Question rules and keeps the Open-answer wording for Open answers.
- [ ] Reply schema: each slot's `format`, plus `choices`, `correctIndexes`, `explanation` and `quote` for choice Questions.
- [ ] Hard checks:
  - the format is allowed for its slot;
  - the indexes are valid and distinct;
  - the right-option counts per format;
  - the quote names a Session Document.
- [ ] Soft checks:
  - each Question's options have equal word counts, using the shared word counter as Learn does;
  - variety: a Round of 3 or more slots uses at least two formats when its slots allow two.
- [ ] Hard and soft problems share one fix request that names every problem. After it, a soft problem is accepted.
- [ ] The saved Round has its options shuffled by ticket 02's helper.
- [ ] The asked-before lines show earlier choice Answers as the option texts picked, with their Verdict.
- [ ] The Hint prompt for a choice Question gives the options and says never to name or rule out an option.
- [ ] Fake Claude builds Rounds in the allowed formats, following the rule, with valid options and a quote from its fake Document.
- [ ] API tests:
  - Rounds with each allowed format;
  - the per-slot formats in the prompt;
  - a disallowed format sent back once;
  - a Final round's slots at Level 4;
  - the default of Open answer only giving today's prompt unchanged apart from the format lines.
  - Update the exact-prompt tests.
- [ ] Opt-in live test: a Round with all three formats passes the checks.
- [ ] Guide 03: the build-Round prompt and schema, and the Hint prompt.

## Comments
