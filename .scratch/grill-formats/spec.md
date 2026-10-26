# Grill question formats

Status: ready-for-agent

## Problem Statement

Every Grill Question is an Open answer: the learner types a reply and waits for Claude to judge it. That suits deep questions, but it is slow and tiring for a quick check of a fact or a term, and some learners would rather mix in faster questions. Learn's Quiz already has choice questions; Grill has none, and there is no way to choose.

## Solution

Grill gains two more Question formats beside Open answer: **Single choice** (pick the one right option) and **Multiple choice** (pick every right option). A new Setting, **Grill question formats**, lets the learner tick one or more of the three; Grill then uses only those. Claude picks the format that fits each Question from the allowed ones; the app checks a choice Answer at once, with no Claude call, and shows the right options, an explanation and a quote straight away. To keep guesses from counting where it matters, Single choice is used only at Levels 1–2 unless it is the only format ticked. The Status and Level rules stay exactly as they are.

## User Stories

1. As a learner, I want to choose which Question formats Grill uses, so that Grill fits how I like to be tested.
2. As a learner, I want Single choice Questions, so that I can check a fact or term quickly.
3. As a learner, I want Multiple choice Questions, so that I am tested on knowing every part of an answer, not just one.
4. As a learner, I want to keep Open answer Questions, so that I still explain ideas in my own words.
5. As a learner, I want Open answer only to be the default, so that Grill behaves as it always has until I change it.
6. As a learner, I want the formats I tick to be remembered after I close the app, so that I set them once.
7. As a learner, I want at least one format always ticked, so that Grill can always ask me something.
8. As a learner, I want a change of formats to apply from the next Round, so that the Round I am in doesn't change under me.
9. As a learner, I want Claude to pick the format that fits each Question, so that each idea is tested in a sensible way.
10. As a learner, I want a Round of three or more Questions to use at least two of my formats where its Levels allow, so that ticking a format means I actually see it.
11. As a learner, I want Single choice kept to Levels 1–2 when I've ticked another format, so that a lucky guess can't mark an idea understood.
12. As a learner, I want Apply and Grill level Questions to be Multiple choice or Open answer, so that being understood still means something.
13. As a learner, I want Single choice used at every Level when it's the only format I ticked, so that my choice is respected, and I want the help text to warn me that guesses can then count.
14. As a learner, I want each Level's purpose kept in choice form (pick the fact; pick the right explanation; pick what happens in a scenario; spot the flaw), so that higher Levels stay demanding.
15. As a learner, I want wrong options to be plausible mistakes, so that I can't rule them out without understanding.
16. As a learner, I want every option of a Question about the same length and with no clues in the wording, so that I can't spot the answer by its shape.
17. As a learner, I want the options shuffled, so that the right one isn't always in the same place.
18. As a learner, I want three to five options per choice Question, so that it is neither trivial nor overwhelming.
19. As a learner, I want a Multiple choice Question to have at least two right options and at least one wrong one, so that it is really "pick all that apply".
20. As a learner, I want my choice Answer checked at once, so that I don't wait for Claude.
21. As a learner, I want a choice Answer to be final once submitted, so that I can't try every option until one is right.
22. As a learner, I want a Multiple choice Answer with all the right options and nothing wrong to be correct, some right and nothing wrong to be partial, and any wrong pick to be wrong, so that the Verdict is fair.
23. As a learner, I want my picks marked right or wrong, the right options shown, an explanation and a quote from my Documents after I answer, so that I learn from every choice Question.
24. As a learner, I want the quote shown even when I was right, so that I can see where the answer comes from.
25. As a learner, I want "Say that again, simpler" to work on a choice Question's explanation, so that I can understand it.
26. As a learner, I want up to three Hints on a choice Question that never name an option, so that I get help without being given the answer.
27. As a learner, I want a Hint used on a choice Question to turn a correct Answer into partial, as it does today, so that the rules are the same for every format.
28. As a learner, I want Give up on a choice Question to show the right options and the explanation and count as wrong, so that it works as it does for Open answers.
29. As a learner, I want Final round Questions to follow the same format rule, so that a Final round still proves understanding.
30. As a learner, I want a choice Question that links two or three ideas to give each idea the same Verdict, so that Final rounds are scored as before.
31. As a learner, I want my Status and Level to move exactly as they do today for every format, so that progress means the same thing.
32. As a learner, I want the Summary to show the options I picked and the right options as text, so that my mistakes are clear when I review them.
33. As a learner, I want choice Questions translated with the rest of the Round, so that switching Language shows them in the other Language.
34. As a learner, I want my picks to stay attached to the right options after a Translation, so that what I answered is shown correctly in either Language.
35. As a learner, I want the Settings row and help text in English and Chinese, so that the page matches my Language.
36. As a learner, I want Rounds already built before this feature to load and show as before, so that my Sessions are unharmed.
37. As a learner, I want later Rounds to know what I picked before, so that Claude doesn't ask me the same thing again.
38. As a learner, I want choice Answers to need no Claude call, so that answering is cheap and fast.

## Implementation Decisions

- **Domain words** (GLOSSARY): Question format (Open answer, Single choice, Multiple choice); Grill question formats (the Setting); Answer covers options picked.
- **The Setting**:
  - Saved in `settings.json` as `grillFormats`: a non-empty list of distinct formats drawn from `open`, `single` and `multiple`.
  - A missing or invalid value means `["open"]`.
  - It is read from the Settings store when each Round is built, never cached, the same way the Quiz length is read.
  - `GET /api/settings` includes it, and `PUT /api/settings` accepts it beside the other Settings. An empty list is refused with 400.
- **Settings page**:
  - A row "Grill question formats" under "Questions per quiz", with three checkboxes: "Open answer", "Single choice", "Multiple choice". The last ticked box is disabled.
  - It saves on change, like the other rows.
  - Help text: "Choice questions are checked instantly. At Apply and Grill level they're multiple choice or open answer, so guesses rarely count." When only Single choice is ticked: "With single choice only, a lucky guess can count."
  - All of it in both Languages.
- **Format-per-Level rule** (pure, shared): given the allowed formats and a Question's Level, which formats that Question may take.
  - Single choice is allowed only at Levels 1–2, unless it is the only format ticked.
  - At Levels 3–4 a Question takes Open answer or Multiple choice, whichever is ticked.
  - Final-round Questions are Level 4 and follow the same rule.
- **Question record**:
  - A Question gains `format` (absent means `open`, so old Rounds load unchanged).
  - A choice Question also has:
    - `choices`, 3–5, stored in the app's shuffled order;
    - `correctIndexes`;
    - `explanation`;
    - `quote`, with location.
  - A choice Answer is stored as `picked`: indexes into the stored choices. The Open answer's text stays in `answer`.
  - The schemas stay in the shared schemas, with types inferred.
- **Answer command**:
  - The Grill answer command takes either the Answer text (Open answer) or the picked indexes (choice).
  - A Single choice Answer has exactly one index; a Multiple choice Answer has at least one.
  - The format must match the Question, and the Question must still be open. Otherwise the request is refused, as invalid Answers are today.
- **Scoring** (pure, no Claude call):
  - Single choice: correct or wrong.
  - Multiple choice:
    - all the right options and nothing wrong: correct;
    - some right options and nothing wrong: partial;
    - any wrong pick: wrong.
  - The Verdict applies to every idea on the Question.
  - The explanation becomes the Question's feedback, and its quote becomes the quote.
  - The existing Grill rules then move each idea's Status and Level unchanged: Hints turn a correct into partial; understood needs a correct, unhinted answer at Level 3+; Final-round pass and fail work as now.
- **Hints**: the existing Hint step, at most three per Question. For a choice Question, the prompt gives the options and tells Claude never to name or rule out an option.
- **Give up**: on a choice Question this makes no Claude call. It records gave-up for every idea and shows the right options and the explanation. On an Open answer it works as today.
- **Simplify**: works on a choice Question's explanation, as it does on an Open answer's feedback.
- **Building a Round (Grill tutor)**:
  - The build-Round prompt gets the allowed formats for each slot (from the format-per-Level rule) and the per-format writing rules:
    - what each Level means as choices;
    - plausible wrong options;
    - 3–5 options, each with the same number of words and about the same characters;
    - no clues in the wording;
    - Multiple choice has ≥2 right options and ≥1 wrong one;
    - an explanation and a quote for each choice Question.
  - The reply schema gives each slot its `format`, plus `choices`, `correctIndexes`, `explanation` and `quote` when it is a choice Question.
  - **Hard checks:**
    - the format is allowed for that slot;
    - the correct indexes are valid and distinct;
    - the counts per format are right;
    - the quote names a Session Document.
  - **Soft checks:**
    - each Question's options have equal word counts;
    - variety: a Round of 3 or more slots uses at least two formats when its slots allow two.
  - Both kinds get one fix request that names every problem. After that, a soft problem is accepted.
  - The app shuffles the options when it saves the Round, with a seed per Session, Round and Question, as Learn's Quiz does.
  - The asked-before lines show earlier choice Answers as the option texts picked, with their Verdict.
  - The Grill tutor gets a getter for the allowed formats, as the Learn tutor gets one for the Quiz length.
- **Grill instructions**: the instructions file gains the choice-Question rules, and keeps the Open-answer wording for Open answers.
- **Question card (web)**:
  - A choice Question shows its options as radio buttons (Single) or checkboxes (Multiple), with Submit, Hint and Give up.
  - Once answered, each pick is marked right or wrong, the right options are marked, and the explanation and quote follow.
  - There is no busy wait for a choice Answer. An Open answer works as today.
- **Summary**:
  - `summary.md` and the Summary screen show a choice Question's Answer as the picked option texts.
  - The mistakes list also shows "Right answer:" with the right option texts.
  - The summarize step itself is unchanged.
- **Translation**:
  - The Round Piece's text includes each choice Question's options and its explanation.
  - The translator sends the correct indexes beside the options so positions stay fixed, as it does for a Lesson's Quiz. The structure check keeps the option count.
  - `picked` and `correctIndexes` stay on the original.
- **Fake Claude**: builds Rounds using the allowed formats, following the format-per-Level rule. Its choice Questions have valid options and a quote from its fake Document.
- **Guides**: product (Grill section, Settings), architecture (shapes, settings.json, API), Claude integration (the build-Round prompt and schema, the Hint prompt), UI (the Question card, the Settings row, exact English labels).

## Testing Decisions

- Tests check behaviour seen from outside: what the API returns and saves, what the learner sees. They don't check internal structure.
- **API seam** (scripted runner, `createTestApp`), covering:
  - the Setting: default, saved, remembered, invalid refused, at least one format;
  - a Round built with each allowed format;
  - the format-per-Level rule reaching the prompt;
  - a disallowed format getting the fix request;
  - choice Answers checked with no Claude call, with each Verdict and its Status and Level effect;
  - a Hint and Give up on a choice Question;
  - a Final round with choice Questions;
  - the Summary showing picks;
  - a Translation keeping the picks in place;
  - old Rounds loading unchanged.
  - Prior art: `settings.test.ts`, `rounds`/`grading`/`finalRounds` tests, `quiz.test.ts`, `translateSession.test.ts`.
- **Pure unit tests:**
  - the format-per-Level rule, with every combination of ticked formats at every Level;
  - the scoring of Single and Multiple choice;
  - the choice-Question checks.
  - Prior art: `grill/rules.test.ts`, `lessonProgress.test.ts`.
- **Component tests** (jsdom, Testing Library):
  - the Question card for Single and Multiple choice, before and after answering;
  - the Settings row: checkboxes, the last ticked box disabled, the help text;
  - each in English and in Chinese (`renderInChinese`).
  - Prior art: `QuestionCard.test.tsx`, `Quiz` tests, `SettingsPage` tests.
- **Opt-in live test:** a Round built with all three formats passes the checks.

## Out of Scope

- **Other formats:** true/false, ordering, matching and fill-in-the-blank.
- **Per-Session settings:** a format choice per Session or per Key idea; the Setting is app-wide.
- **Changing an answer:** retrying or changing a choice Answer.
- **Learn's Quiz:** it is unchanged; the Quiz length already covers it.
- **Grading Open answers:** how Claude judges an Open answer is unchanged.
- **Rebuilding Rounds:** Rounds already built are never rebuilt to new formats.

## Further Notes

- The guessing rule (Single choice only at Levels 1–2 unless it is the only format) was chosen with the learner. Single choice with four options is guessed right one time in four. All-or-nothing Multiple choice with five options, two of them right, is guessed right about one time in 25. The rule is easy to change later, so no ADR.
- Tickets: `.scratch/grill-formats/issues/01..05`. 01 and 02 can be built in parallel; 03 needs both; 04 and 05 need 02.
