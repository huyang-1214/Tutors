# 02: The translate step

**What to build:** A Claude step that translates one piece into a Language and checks the result: same structure, quotes unchanged, maths unchanged, with one retry on a failed check. It runs on the Session's model outside both Modes' Claude conversations. Fake Claude "translates" with a visible marker. Spec: `.scratch/translation/spec.md` (The translate step and command; settled decisions on checks and fake Claude).

**Blocked by:** 01 (piece shapes and the Translations module)

**Status:** ready-for-agent

- [x] Translation instructions (new, short, in the style of the existing instruction files; recorded in this ticket's Comments) plus the Language instruction for the target Language
- [x] One prompt per piece kind: target Language, Directions, the translated glossary so far as term pairs, the piece's translatable text as JSON; reply schema of the same shape
- [x] Checks: structure (ids, counts and order of sections, Quiz questions and choices, correct-answer positions, takeaway ideas), quotes unchanged, maths (`$…$`, `$$…$$`) unchanged; one retry with the reason, then the step fails for that piece
- [x] No conversation: no resume, no conversation id saved; the Session's model; the request carries the target Language
- [x] Fake Claude: prefixes "[中文] " / "[EN] " to each text, keeping quotes and maths, so the checks pass
- [x] Unit tests for each check; scripted-runner tests for the prompt and a retry
- [x] Opt-in live test: one Lesson translated into Chinese on real Claude passes the checks

## Comments

- 2026-10-25: Built. Only the Claude layer changed (`server/claude/**`); nothing calls the step yet.
  - **The API, for 03** (`server/claude/translator.ts`):
    - `createTranslator(runner): Translator`. Wire it in `app.ts` with `createTranslator(deps.runner)`. It takes no Language getter: the caller passes the target.
    - `translator.translatePiece({ records, piece, target, sessionFolder, signal? }): Promise<SessionRecords>`.
      - `records` are the originals as saved, with their Translations so far.
      - `piece` is a `TranslationPiece` from `missingPieces(records, target)`.
    - What it does:
      - Takes the piece's units with `unitsOf`, keeps those where `!hasVersionIn(kind, unit, target)`, and sends only those.
      - Returns the records with `withTranslation(unit, target, text)` set on each unit it sent. Nothing else changes.
      - Makes no call and returns the same `records` object when nothing is missing.
      - Saves nothing. 03 writes back the changed record: `session` for the Briefing, `learn` for a Lesson or Learn's Ask Claude, `grill` for a Round, Grill's Ask Claude or the Summary.
    - Failures:
      - A reply that fails a check twice throws `ClaudeReplyError` ("Claude's translate reply was invalid twice: …"). The piece stays untranslated; catch it, note the piece, and go on.
      - A cancelled call throws the signal's reason, as every step does.
    - The glossary pairs come from `records.session.glossary`. So translate the Briefing first and pass the records with it saved: later pieces then get its terms.
  - **The request**:
    - Built by hand, not by `conversationRequest`: one call per piece, as the new step `translate`.
    - Context `{ piece, target, text }`, where `text` is the JSON sent.
    - Runs with `mode: null`, `sdkSessionId` never set (the retry doesn't resume either), the Session's model and `language: target`.
    - `instructions` is `instructionsIn(target, translationInstructions)`: the new `translationInstructions.md`, plus `chineseInstruction` when the target is 中文. English has no Language instruction, so it adds nothing.
  - **`RequestBase.mode` is now `Mode | null`**. `null` marks a one-off call outside both Modes. The SDK runner then sets `persistSession: false` (no transcript is kept, so nothing is left in the Session's projects folder) and gives no skills and no tools. Claude needs no Read: everything is in the prompt.
    - `callStep` doesn't keep the conversation id between attempts when the mode is `null`. Its retry prompt is the full step prompt plus the reason, as before.
    - `conversationRequest` returns `mode: Mode`, and `CompactRequest` requires a Mode.
  - **The prompt**, one line each:
    - `Step: translation of <what> into <English | Simplified Chinese (简体中文)>.` `<what>` is one of:
      - "the briefing (its summary, key ideas and glossary)"
      - "lesson N and its quiz"
      - "round N's questions, hints and feedback"
      - "Learn's/Grill's answers to the learner's side questions"
      - "Grill's summary"
    - The Directions line.
    - `Glossary so far, translated: Interest → 利息; …. Use these translations of its terms.`, or `(none yet).` These are the terms with a version in both Languages (source → target). The learner's own terms are left out.
    - The "return the same JSON" rule.
    - For a Lesson, a line on keeping each choice in place.
    - The maths rule.
    - When the piece has quotes, the list of quotes to keep.
    - Last, the JSON on one line.
  - **The JSON sent, and the reply schemas** (`replySchemas.ts`, `translate…ReplySchema`). Each is the records' text shape (`…TextSchema`):
    - Briefing: `{ briefing?: BriefingText, ideas?: [{ id, title, description }], glossary?: [{ term, definition }] }`. Only the missing units are sent. Ideas are matched by id, terms by their place in the list sent.
    - Lesson: `LessonText`, with each Quiz question's `correctIndexes` beside its choices. They are dropped again before saving.
    - Round: `RoundText`.
    - Ask Claude: `{ answers: SideQuestionText[] }`, matched by place. The learner's questions are not sent.
    - Summary: `GrillSummaryText`.
    - A unit only partly covered (a Hint added since) is sent whole and its Translation replaced.
  - **Checks** (`translationChecks.ts`, pure). Each takes the JSON sent and the JSON returned and gives the first problem, with the path to it, or null.
    - `structureProblem`: the same fields (none missing, none added), the same item counts, the same order, `id`/`ideaId`, numbers and booleans unchanged, and text where the original has text. One check covers ids, sections, Quiz questions and choices, correct-answer positions (the `correctIndexes` sent) and takeaway ideas.
    - `quotesProblem`: each text keeps every quote of the original's text at the same place, word for word. Its quotation marks may change.
    - `mathsProblem`: each text has exactly the original's maths expressions, in any order, and no others. Maths is read as the safe renderer reads it: `$$…$$`, then `$…$` whose `$`s don't touch a space, so "$5 and $10" is not maths.
  - **Decision: what counts as a quote.** The spec doesn't say how to tell a quote in Claude's text. A quote is a passage in `"…"`, `“…”`, `「…」` or `『…』` of at least 4 words, a Han character counting as one word (as `countWords` counts; punctuation is no word), so 4 Han characters make a quote. Shorter quoted text is a term or a phrase (“The right answer”, “复利”) and is translated. (Changed in the review fixes, 2026-10-25: a Han character first counted as half a word.) The prompt lists the quotes found, so Claude is told exactly what to keep.
  - **Decision: Verdicts.** The spec's check list names Verdicts; this ticket's doesn't. Verdicts are not in any text shape, so they are never sent and the overlay always takes them from the original.
  - **Fake Claude**: `translate` returns the JSON sent with "[中文] " or "[EN] " before every text (ids and numbers kept). Each text is kept whole, so quotes and maths survive and the checks pass. `npm run dev:fake` and every API test with the harness get it by default.
  - **The translation instructions** (`server/claude/translationInstructions.md`), as written:

    > # Learn & Grill: Translation
    >
    > You are the translator inside Learn & Grill. Each app message gives one piece of a session (its briefing, a lesson with its quiz, a round of questions, answers to side questions, or the summary) as JSON, and the language to translate it into; reply with that JSON only, translated.
    >
    > ## What you translate
    >
    > - Every text in the JSON, and nothing else: keys, ids, numbers and the number and order of items stay exactly as they are.
    > - Say what the original says, in natural, plain words for a newcomer; add nothing and leave nothing out. Keep the markup: paragraphs (blank lines), `- ` lists, `**bold**` and `*italic*`.
    > - Use the glossary's translations of its terms wherever those terms appear.
    > - When the documents are in another language than the one you translate into, give the documents' own term in brackets after a term the first time you use it.
    >
    > ## What you never change
    >
    > - Quotes from the documents: copy them exactly, in their own language. The message lists them.
    > - Maths between `$...$` or `$$...$$`: copy every expression exactly as it is.
    > - A quiz's choices stay in their places, so its `correctIndexes` still name the right ones.

  - **Tests**:
    - `server/claude/translationChecks.test.ts` (10): each check accepts a good translation and rejects its own faults.
    - `server/claude/translator.test.ts` (8), on the scripted runner:
      - the Briefing in one call, without the learner's own
      - the request: no Mode, no conversation, the model, the Language, the instructions
      - the Lesson prompt and its JSON
      - Quiz answers kept
      - a Round into English, with Answers left alone
      - a retry with the reason that resumes nothing
      - failing twice
      - only missing units sent, and no call when none are missing
    - Live (`sdkRunner.live.test.ts`, "translates a Lesson into Chinese, keeping its structure, quote and maths"): passed on real Claude (Sonnet 5.5), 2026-10-25, in about 15 s.
