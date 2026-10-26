# 03: The translateSession command

**What to build:** "Translate" translates every piece of the Session missing in the current Language, the Briefing first, saving each as it passes, with "Translating 3 of 14…" as the busy message. Switching the Language stops it after the piece in progress. A piece that fails twice is left untranslated, and Retry translates only what's still missing. Start over, Copy, Delete and Restore treat Translations like the rest of what they act on. Spec: `.scratch/translation/spec.md` (The translate step and command; settled decisions).

**Blocked by:** 01 (records and module), 02 (the translate step)

**Status:** ready-for-agent

- [x] `translateSession` handler: refused when nothing is missing; busy message with progress in the current Language (server strings); pieces in order; each saved as soon as it passes; the translated glossary passed to later pieces
- [x] Reads the Language before each piece and stops if it changed; finished pieces kept
- [x] Failed pieces: the rest carry on; the command ends with an error naming them; Retry re-sends it and translates only what's missing
- [x] Saved pages and the Summary file re-rendered as pieces are translated
- [x] Start over drops that Mode's Translations with its progress (Briefing's kept) and cancels a running translation; Copy copies none; Delete and Restore keep them
- [x] API-seam tests: whole Session translated with progress; Quiz answers, Answers, Directions, Notes and quotes untouched; failure and Retry; Language switch mid-run; only new pieces after more study; Start over / Copy / Restore

## Comments

- 2026-10-25: Built.
  - **The handler** (`server/sessions/translateSession.ts`, `createTranslateSession(store, translator, language)`):
    - Wired in `app.ts` with `createTranslator(deps.runner)`. The "shared" branch of the router sends `translateSession` there and every other shared command to `sharedCommands`, whose handler type now excludes it. The old "not available yet" refusal is gone.
    - The target is `language()` when the command starts. The work list is `missingPieces(records, target)`. An empty list is refused with `SessionRuleError` (409): "Nothing in this Session is left to translate." / "这个会话没有要翻译的内容了。"
    - For each piece, in order:
      - It reads `language()` and stops (no error) if it changed.
      - It says which Modes the piece belongs to (see Cancelling), then sets the busy message `server.busy.translating(n, count)`: "Translating 3 of 14…" / "正在翻译第 3 项，共 14 项…".
      - It reads the records afresh, so each piece gets the glossary the Briefing's translation saved.
      - It calls `translatePiece` and saves the changed record: `store.write` for the Briefing, `writeLearn` for a Lesson or Learn's Ask Claude, `writeGrill` for a Round, Grill's Ask Claude or the Summary. Each save re-renders that record's files and is published with the next busy message, so a piece shows translated as soon as it is done.
    - A `ClaudeReplyError` (failed the checks twice) is noted, and the run goes on. Any other error (the runner failing, say) ends the run at once, with that error shown. Pieces already saved stay saved.
    - At the end, if any pieces failed, it throws an error naming them in the Language of that moment: "Couldn't translate the Briefing and Lesson 1. Retry translates what is still missing." / "没能翻译导读和第 1 课。点重试会翻译还没翻译的部分。" The first failure is its `cause`, so the server log keeps the reason. Retry re-sends `translateSession`, which translates only what is still missing.
    - Piece names are `server.translation.pieces`: the Briefing, Lesson N (by number, as the saved pages' footer names it), Round N, Learn's/Grill's Ask Claude answers, the Summary.
  - **The service** (`server/sessions/service.ts`):
    - `keepsShownError` no longer covers `translateSession`. It clears the shown error when it starts, as a Mode's Claude command does, and its failure is stored as `view.error` with Retry. Its refusal (a `RuleError`) is still answered with 409 and leaves the shown error as it was.
    - Cancelling: `PendingCommand` gains `workingFor: Mode[]`, which starts as `modesWorkedFor(command)` (its own Mode, none for a shared command). `CommandContext` gains `workingFor(modes)`. A Start over (`modeStartedOverBy` in `shared/modes.ts`, which replaces `commandsCancelledBy`) aborts every pending command working for its Mode. When a running command calls `workingFor`, it is aborted at once if a Start over of one of those Modes is already queued behind it.
    - The translation calls `workingFor` before each piece: both Modes for the Briefing, `learn` for a Lesson and Learn's Ask Claude, `grill` for a Round, Grill's Ask Claude and the Summary.
  - **Decision where the spec was silent: what Start over cancels.** I read "cancels it like any running command of that Mode" as: the translation counts as a command of the Mode whose piece it is on.
    - A Start over of that Mode, or of either Mode while the Briefing is on, cancels the whole run. The piece in progress is not saved, the pieces done are kept, there is no error, and the banner comes back for what is left.
    - A Start over of the other Mode waits behind the translation, like any other queued command.
    - A queued Start over also stops the translation as it reaches that Mode's first piece, before any call. Otherwise Grill's Round would be translated just before Grill's Start over dropped it.
    - A queued (not yet running) translation isn't cancelled by a Start over.
  - **Start over, Copy, Delete, Restore** needed no code. Start over replaces the Mode's progress record whole, so its Translations go with it, and `session.json` (the Briefing's) is untouched. Copy makes a new record from the form. Delete hides the record, and Restore unhides or copies it whole.
  - **Web** (`web/src/components/ErrorBanner.tsx`): the error is now stored, so a failed translation would have counted as a "shared" error on a Mode's starting state, blocking its start. For example, a Session begun in Learn whose translation failed, then opened in Grill, would have been stuck on "Claude couldn't read the documents". The start effect and `StartingState` in `SessionPage`/`LearnPage` now use `isOwnErrorOf(mode, error)` (only that Mode's own command). Nothing else changed: the ErrorBanner on both Modes' screens still shows the failure with Retry (`isErrorOf`).
  - **Tests**:
    - `server/api/translateSession.test.ts` (13):
      - the whole Session in order with progress, each piece saved before the next, the glossary passed on
      - Quiz answers, Answers, quotes, Directions, Notes and Ask Claude questions untouched
      - the saved Lesson page and the Summary file
      - a failed piece, then Retry translating only it
      - failed pieces named in English
      - a Language switch mid-run
      - only the new Lesson after more study
      - refused when nothing is missing
      - Start over dropping its Mode's Translations
      - Start over cancelling while on its Mode's piece, waiting while on the other Mode's, stopping the run as it reaches its Mode's pieces, and either Mode's cancelling on the Briefing
      - Copy; Delete and Restore
    - `web/src/screens/SessionPage.test.tsx` (+1): Grill starts while a failed translation is shown.
    - Removed: `translation.test.ts`'s "refused until translating is built".
  - `guidance/02-ARCHITECTURE.md` command flow notes the routing and the cancelling.
- 2026-10-25: Review fixes (branch `translation-fix`).
  - **Spec fixes, test-first:**
    - *A run ended by another error still names the failed pieces.* When a non-`ClaudeReplyError` error (the runner failing, say) ends `translateSession` after some pieces failed their checks, the error names those pieces and gives the ending error's message: `server.translation.stopped(pieces, reason)`, e.g. "Couldn't translate Round 1, and then translating stopped: Claude stopped responding. Retry translates what is still missing." / "没能翻译第 1 轮，之后翻译中断了：…。点重试会翻译还没翻译的部分。" The ending error is its `cause`. Retry is unchanged. With no failed piece, the error is shown as it is. A refusal (`RuleError`) or `SessionNotFoundError` is rethrown as it is. Test: `translateSession.test.ts`, "still names the pieces that failed when another error ends the run".
    - *Additions are filed under the Language their call was made in.* `grade`, `hint`, `explain` (tutor.ts) and `simplify` (modeSteps.ts) now return `writtenIn` from `callStep`. Grill's answer, hint, giveUp and simplify and Learn's simplify pass it to the additions rule. The handlers' `shown()` no longer returns a Language. Test: `translationRewrites.test.ts`, the Language switched while a Hint call is held. It passed before the change too: the handler and the Tutor read the Language in the same tick. It pins the behaviour now that the Tutor's Language is the one used.
    - *Quote rule:* a Han character counts as one word (`countWords`, with punctuation not counted), so 4 Han characters in quotation marks are a quote. The prompt's list of quotes follows (`quotesOf`). Tests in `translationChecks.test.ts` and `translator.test.ts`. Ticket 02's Comment is updated.
  - **Documents:** the spec's Records bullet on additions and ADR 0005 now say both versions are always kept, and that an addition in the Language of a piece's Translation makes that version the base (original), the other its Translation, counting as missing. `guidance/02-ARCHITECTURE.md` (folder tree, §2.3 module rows, §2.4 shapes and view, §2.5 `translateSession` and "Translating N of M…") and `guidance/04-UI.md` (`isOwnErrorOf`) are updated. `GLOSSARY.md` gains **Piece**.
  - **Refactors (behaviour unchanged):**
    - `translationPieceSchema` is in `shared/schemas.ts`. `TranslationPiece` is inferred from it, and the translate step's context uses it.
    - `shared/translations.ts` is split by concern:
      - `translations.ts`: units, versions and the overlay, plus `otherLanguage`.
      - `translationPieces.ts`: one table by piece kind (units, Modes, `savedIn` record, name), with `allPieces`, `missingPieces`, `modesOf`, `savedIn`, `pieceName` and the estimate.
      - `translationAdditions.ts`: `withAddedText` became `withAdditionIn`, with the steps `promoted`, `keptOnOriginal` and `trimmed`. `grillWithAddedText` became `grillWithAdditionsIn`.
      - `shared/jsonWalk.ts`: the JSON walks (`identityKeys`, `Json`, `isRecord`, `overlaid`, `covers`, `stillTranslates`, `stringsOf`). The checks and fake Claude use them too.
    - The translator's `switch` is a table keyed by piece kind (`pieceRequests`), with each kind's reply schema.
    - `shared/words.ts` gains `hasHan`. `languageOfText` uses it, and the quote rule uses `countWords`.
    - Language names: `languageNames` moves to `shared/strings/languages.ts` (still exported from the strings index) and is the one source. The banner's English names are `languageNames`; the Chinese banner keeps 英文. The translator's prompt names the Language by `languageNames` ("into 中文"; the Language instruction says Simplified Chinese). `otherLanguage()` replaces the banner's map and the translator's ternary.
    - The store has `readRecords` / `writeRecords(sessionId, Partial<SessionRecords>)`. `write`, `writeGrill` and `writeLearn` go through the same save, and `translateSession` and `testApp.changeRecords` use them.
    - `server/api/translationTestSupport.ts` holds the Translation tests' helpers (`studiedInEnglish`, `send`, `folderFile`, `savedRecord`, `roundInChinese`, `lessonReply`, and the `idea`/`term` builders). It is used by the API tests, `translator.test.ts` and `shared/translations.test.ts`. `translateSession.test.ts` builds its `studiedEveryPiece` on `studiedInEnglish`.
    - Code comments say "Side questions" for the domain thing. The learner-facing piece names stay "Ask Claude answers".
