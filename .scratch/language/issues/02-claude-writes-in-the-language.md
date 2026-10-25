# 02: Claude writes in the Language

**What to build:** With 中文 selected, every Claude call in both Modes carries the Language instruction, so Claude writes in Simplified Chinese from the next call on, even in a Claude conversation that started in English. With English, requests are byte-identical to today's. Spec: `.scratch/language/spec.md` (Implementation Decisions: Claude writes in the Language, including the instruction text to copy exactly).

**Blocked by:** 01 (the Language getter)

**Status:** ready-for-agent

- [x] The Claude layer takes the Language getter; every step (brief, findSources, simplify, compact, all Grill steps, all Learn steps) sends the Mode's instructions plus, for Chinese only, a blank line and the Language instruction, copied exactly from the spec
- [x] The Language is read when each call is made, so a switch between two calls changes only the next one; a running call is untouched
- [x] The step request carries `language` beside `model`
- [x] The real SDK runner passes the instructions through unchanged (it already appends them to the system prompt)
- [x] API-seam tests: for each step kind, Chinese adds exactly the block and English adds nothing; compact and a resumed conversation carry it; switching between two calls
- [x] Opt-in live test: a Briefing with Chinese selected contains Han characters in its summary and still matches the reply schema

## Comments

- 2026-10-25: Built.
  - `server/claude/instructions.ts`: `chineseInstruction` (the spec's text, verbatim) and `instructionsIn(language, instructions)`, which appends `\n\n` + the instruction for `"zh"` and returns the Mode's instructions untouched for `"en"`.
  - `RequestBase` (`server/claude/runner.ts`) gains `language: Language` beside `model`, so every step request and every Compact request carries it. `request.instructions` is what the system prompt gets: the Mode's file plus the block for 中文. `sdkRunner.ts` is unchanged; it already appends `request.instructions`.
  - Where the block is added: `callStep` (`stepCaller.ts`) builds the request's instructions once, from the call's `language` and the Mode's `instructions` (a `StepCall`'s `instructions` is still the Mode's file alone). Compact, which doesn't go through `callStep`, does the same in `modeSteps.ts`.
  - Where the Language is read: `createModeSteps(runner, setup, language)`, `createGrillTutor(runner, language)` and `createLearnTutor(runner, language)` take the getter, and each step method passes `language: language()` beside `model: session.model` at the moment it calls `callStep`/`runner.compact`. `app.ts` passes `settings.language` into `openSessionsFolder`, which hands it to both tutors.
  - Decision where the spec was silent: a step's retry (after a rejected reply) keeps the Language its first attempt was asked in, because the retry is part of the running call. Tested by switching while the first grading attempt is held and then rejected.
  - Tests: `server/api/language.test.ts` (6 tests). It drives every Grill step plus Simplify and Compact, and every Learn step (Lessons, the Review lesson, a rewrite through "Add to this lesson", a Side question, Simplify, Compact), on fake Claude's replies. With 中文, each request has exactly `${modeInstructions}\n\n${languageInstruction}` and `language: "zh"`, resumed ones included. With English, each has the Mode's instructions alone and `language: "en"`. A conversation that started in English gets the block on its next, resumed call. The test file has its own copy of the instruction text, so a change to the app's copy fails it. Existing tests that build requests by hand (`app.test.ts`, `scriptedRunner.test.ts`, the live tests) and the Compact `toEqual` in `renameCompactClear.test.ts` gained `language: "en"`.
  - Live: `sdkRunner.live.test.ts` has a new test that runs the Grill Tutor's `brief` on the real SDK runner with `() => "zh"`. It checks that the summary contains Han characters and that each raw reply passes `briefReplySchema`. Ran once on 2026-10-25: passed (about 18 s).
  - For ticket 08: the getter reaches `openSessionsFolder` as its `language` parameter. Pass it on to the commands (`createGrillCommands`, `createLearnCommands`, the briefing) the same way, and call it when the text is built.
