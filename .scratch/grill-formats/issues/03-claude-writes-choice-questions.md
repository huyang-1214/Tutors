# 03: Claude writes choice Questions

**What to build:** When a Round is built, each slot gets the formats it may take: the ticked formats, filtered by the format-per-Level rule. Claude picks a format per Question and, for choice Questions, writes the options, the right ones, an explanation and a quote. The reply is checked, gets one fix request naming every problem, and is saved with its options shuffled. Hints on a choice Question never name an option. Spec: `.scratch/grill-formats/spec.md` (Building a Round, Grill instructions, Hints, Fake Claude).

**Blocked by:** 01 (the Setting and the format-per-Level rule), 02 (the record, the shuffle helper)

**Status:** ready-for-agent

- [x] The Grill tutor gets a getter for the ticked formats, read when each Round is built, wired in `createApp` the way the Learn tutor gets the Quiz length.
- [x] Build-Round prompt:
  - each slot's allowed formats;
  - what each Level means as choices: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw;
  - plausible wrong options;
  - 3–5 options with the same number of words and about the same characters;
  - no clues in the wording;
  - Multiple choice has ≥2 right options and ≥1 wrong one;
  - an explanation and a quote for each choice Question.
  - The exact new lines are recorded in Comments and in guide 03.
- [x] The instructions file gains the choice-Question rules and keeps the Open-answer wording for Open answers.
- [x] Reply schema: each slot's `format`, plus `choices`, `correctIndexes`, `explanation` and `quote` for choice Questions.
- [x] Hard checks:
  - the format is allowed for its slot;
  - the indexes are valid and distinct;
  - the right-option counts per format;
  - the quote names a Session Document.
- [x] Soft checks:
  - each Question's options have equal word counts, using the shared word counter as Learn does;
  - variety: a Round of 3 or more slots uses at least two formats when its slots allow two.
- [x] Hard and soft problems share one fix request that names every problem. After it, a soft problem is accepted.
- [x] The saved Round has its options shuffled by ticket 02's helper.
- [x] The asked-before lines show earlier choice Answers as the option texts picked, with their Verdict.
- [x] The Hint prompt for a choice Question gives the options and says never to name or rule out an option.
- [x] Fake Claude builds Rounds in the allowed formats, following the rule, with valid options and a quote from its fake Document.
- [x] API tests:
  - Rounds with each allowed format;
  - the per-slot formats in the prompt;
  - a disallowed format sent back once;
  - a Final round's slots at Level 4;
  - the default of Open answer only giving today's prompt unchanged apart from the format lines.
  - Update the exact-prompt tests.
- [x] Opt-in live test: a Round with all three formats passes the checks.
- [x] Guide 03: the build-Round prompt and schema, and the Hint prompt.

## Comments

- 2026-10-26: Built.
  - **Wiring:** `createGrillTutor(runner, language, grillFormats)`; `server/app.ts` passes `settings.grillFormats`. `buildRound` reads it once per call and gives each slot `allowedFormatsAt(formats, slot.level)` (a Final round's slots are Level 4).
  - **Step context** (`runner.ts`): each buildRound slot gains `formats`, each idea `sources` (fake Claude takes its quote's location from them).
  - **Prompt** (`server/claude/tutor.ts`):
    - Under each slot's Level line: `Format: open.` (one format) or `Format: open or multiple, whichever fits.` / `Format: open, single or multiple, whichever fits.`
    - When some slot allows single or multiple, before the glossary line (`choiceLines()`):
      - `Formats: open, the learner writes the answer; single, the learner picks the one correct choice; multiple, the learner picks every correct choice.`
      - `A single or multiple question keeps its level as choices: Warm-up, pick the fact; Explain, pick the right explanation; Apply, pick what happens in a scenario; Grill, spot the flaw.`
      - `Give it 3 to 5 choices. Every wrong choice is a plausible mistake, one a learner who half-knows the idea would make.`
      - `Every choice has the same number of words and about the same number of characters, with no clue in the wording; the app shuffles the order.`
      - `single has exactly one correct choice; multiple has at least two correct choices and at least one wrong one. correctIndexes count from 0.`
      - `Give it an explanation (why the correct choices are right and the others wrong) and a quote: the shortest passage from the documents that settles it, quoted exactly with its location.`
      - `Use at least two different formats across the round.` (only for 3+ slots that allow two formats between them)
      - The last line becomes `Return the questions with their slot number, format and text, and for a single or multiple question its choices, correctIndexes, explanation and quote.`
    - Open answer only (the default): today's prompt plus the `Format: open.` lines; nothing else changes.
  - **Reply schema** (`replySchemas.ts`): each question gains `format?` (absent = open), `choices?` (3–5), `correctIndexes?`, `explanation?`, `quote?`. Choice parts written on an open question are dropped.
  - **Checks** (`server/claude/roundChecks.ts`, pure): `roundHardProblems(reply, slots, fileNames)` and `roundSoftProblems(reply, slots)` each return every problem as a list; `needsVariety(slots)`. The slot-numbering check moved here unchanged. Hard: numbering, format allowed, choice parts present, distinct and valid indexes, single exactly 1 right, multiple ≥2 right and ≥1 wrong, quote's file a Session Document. Soft: equal word counts (`countWords`), variety.
  - **One fix request:** done without touching `stepCaller`: the buildRound `checkReply` returns the hard problems followed by the soft ones when any hard one exists; `softCheckReply` returns the soft ones otherwise. So the retry names everything, and after it a soft-only reply is accepted.
  - **Rules/commands:** `roundBuilt` now takes `questions: WrittenQuestion[]` (`server/grill/rules.ts`: `{text, format?, choices?, correctIndexes?, explanation?, quote?}`); an open Question is saved with no `format`, as before. `grillCommands.buildRound` runs `withChoicesShuffled(round, sessionId)` on the new Round before saving.
  - **Asked-before lines:** a choice Answer is `Asked before on i1: "<q>". Picked: "<option>", "<option>" (<verdict>).` (option texts from 05's `optionsAt`); a given-up choice Question still says `Answer: "I don't know"`.
  - **Hint prompt:** a choice Question adds, after the question line, `It is a single choice question (one choice is right). Its choices:` (or `It is a multiple choice question (select all that apply). Its choices:`) and `- <choice>` lines, and after the Write-hint line `Never name a choice or rule one out: the learner still has to pick for themselves.`
  - **Instructions** (`grillInstructions.md`, mirrored in guide 03 §3.4): the opening line adds "or by picking the correct choices"; a new "Choice questions" section; the hint bullet says a hint on a choice question never names a choice or rules one out. The Open-answer wording is kept.
  - **Fake Claude:** each slot takes the first of its formats the Round hasn't used yet (else its first), so Rounds mix formats; choice options have three words each; the quote cites the slot's idea's first source.
  - **Decisions where the spec was silent:** formats are named in the prompt by their JSON values (open/single/multiple); the hard checks report every problem rather than the first; the option count 3–5 stays in the reply schema as Learn's does.
  - **Tests:** `server/api/choiceRounds.test.ts` (each format, the mix, per-slot formats and the exact choice lines, the Final round at Level 4, Single only at every Level, a disallowed format sent back once, hard and soft problems in one fix request then soft accepted, asked-before picks, the choice Hint prompt, fake Claude), `server/claude/roundChecks.test.ts`, the exact-prompt and context tests in round1/nextRound/finalRounds/startOver, and an opt-in live test in `sdkRunner.live.test.ts` (not run here).
- 2026-10-26: Review fixes (the code review of `master...grill-formats`), one commit per item or two.
  1. **Settings help, Single choice only:** `shell.grillFormatsHelp(singleOnly)` keeps "Choice questions are checked instantly." and swaps only the second sentence for "With single choice only, a lucky guess can count." (Chinese the same, with no space between sentences). `grillFormatsSingleOnlyHelp` is gone. Tests and guide 04 updated.
  2. **Repeated picks:** the `choicesPicked` rule refuses an index picked twice ("Pick each option only once.") on either format, where it used to drop the repeat. Rules and API tests added; guide 02's command line says "picked once".
  3. **Derived types:** `shared/schemas.ts` has `choicePartsSchema` / `ChoiceParts`, `choiceQuestionSchema` / `ChoiceQuestion` (saved: every part) and `shownChoiceQuestionSchema` / `ShownChoiceQuestion` (right options, explanation and quote optional). The hand-written type in grillLimits is gone. `isChoiceQuestion` narrows a saved Question to `ChoiceQuestion`; the web reads choice Questions through the new `isShownChoiceQuestion`, so SummaryScreen now checks `correctIndexes` is there before showing the right options. `optionsAt` takes a `ShownChoiceQuestion`.
  4. **`isChoiceFormat(format)`** sits beside `questionFormatSchema` (with `choiceFormatSchema` / `ChoiceFormat`) and serves `isChoiceQuestion`, the Round checks and the tutor. `roundBuilt` no longer needs it: it spreads the written Question's `choice` bundle.
  5. **The bundle:** `ChoiceParts` is the one name. `WrittenQuestion` is now `{ text, choice?: ChoiceParts }`; the tutor parses a checked reply Question with `choicePartsSchema` into `choice`; `questionFieldsSchema` and `buildRoundReplySchema` spread `choicePartsSchema.partial().shape` (the reply keeps its non-empty quote and a `format` that may be `open`); the test harness's `ChoiceParts` is the schema's. `WrittenReply` (replySchemas) names a build-Round reply's Question once. Side effect: the reply's `correctIndexes` is now `min(1)` like the saved one, so an empty list fails the reply schema rather than a Round check.
  6. **Duplicated rules:** `choicesSchema` with `minChoices` / `maxChoices` serves Grill's Questions, the build-Round reply, Learn's Quiz and both Lesson reply schemas; `roundQuestionsOf` gives saved and shown Rounds their 1 to 5 Questions. The rules now own the format refusals: `questionToGrade` (exported, dry-run by the command before grading) and `questionToPick` (behind `choicesPicked`). The `answer` command sends a written Answer to grading and anything else to the picks check. One change at the edges: an Open answer sent with both a written Answer and picks is graded and the picks ignored, where it used to be refused; an Open answer sent with neither is refused with "That question takes a written answer." rather than "Write an answer first.". The translator's line is `correctIndexesLine("quiz question" | "question")`; both prompts are unchanged.
  7. **Module homes:** `withExplanationAsFeedback` is exported from `shared/translationAdditions.ts`; `orList(words)` is in `server/claude/promptLines.ts`.
  8. **Words:** the choice lines, the Hint prompt, `grillInstructions.md` (and its mirror in guide 03) and the Round checks' problems say "option" (e.g. "Give it 3 to 5 options, in choices.", "It is a single choice question (one option is right). Its options:", "Never name an option or rule one out: …", "question 1 has options of 1, 2, 4 words: give every option the same number of words."). The level table's older "pick the right choice" was left as it was. The web's `grill.rightOption` and `grill.rightAnswerLabel` became one `grill.rightAnswer`; the Summary now tags a mistake's right options "Right answer" as the card does, instead of "Right answer: " as text. `server.summary.rightAnswer` stays, as summary.md needs its own bold label.
  9. **Guides:** `roundChecks.ts` is in guide 02's folder tree, with `isShownChoiceQuestion` and `withExplanationAsFeedback`; the `sessionViewSchema` comment is rewrapped.
