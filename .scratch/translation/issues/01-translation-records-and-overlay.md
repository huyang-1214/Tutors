# 01: Translation records and the "which version" module

**What to build:** Records can hold Translations beside their originals, and one pure module decides which version of each piece is shown. The Session view, prompts, saved Lesson pages, reference sheets and the Summary file all use the current Language's version when there is one. The view also says how many pieces are missing in the current Language. Nothing translates yet; tests put Translations into records directly. Spec: `.scratch/translation/spec.md` (Records; One module for "which version"; settled decisions on saved files and prompts).

**Blocked by:** none (built on the `language` branch)

**Status:** ready-for-agent

- [x] Schemas: optional `writtenIn` and `translations` on each piece (the Briefing with its Key ideas and glossary entries, each Lesson, each Round, each Ask Claude answer, the Summary); optional `rewordedByYou` on Key ideas and `editedByYou` on glossary entries; old records load unchanged
- [x] New Claude writing records `writtenIn` = the Language at the time
- [x] Translations module: a piece's language (recorded, else Han detection); has-version-in; overlay in a Language (text from the translation, everything else from the original); missing pieces in a Language in translation order (Briefing first); estimate (pieces × ~25 s, rounded up to minutes); learner-owned text (Answers, Directions, Notes, questions asked, ideas added/reworded, glossary entries edited) never counts as missing
- [x] The Session view is the overlay in the current Language and carries `translation: { missingPieces, minutes } | null`
- [x] Prompts that include earlier Claude text are built from the overlay; commands still save to the original records
- [x] Saved pages and the Summary file render from the overlay; the store remembers the Language they were rendered in and re-renders them when a Session is opened in the other one
- [x] The `translateSession` command added to the shared command schema (handler comes in 03; until then it is refused as "not available yet" or left unrouted, as fits)
- [x] Unit tests for the module; API-seam tests for the view, prompts, a saved page and the Summary file with hand-made Translations

## Comments

- 2026-10-25: Built.
  - **Records** (`shared/schemas.ts`). Every new field is optional, so old records load unchanged.
    - Each translatable record ("unit") has `writtenIn?: Language` and `translations?: Partial<Record<Language, XText>>`, where `XText` is the record's translatable text in the same shape as its own fields. The text schemas and types are exported: `briefingTextSchema`/`BriefingText` `{ summary, simplerSummary? }`, `keyIdeaTextSchema`/`KeyIdeaText` `{ title, description }`, `glossaryTermTextSchema`/`GlossaryTermText` `{ term, definition }`, `lessonTextSchema`/`LessonText` `{ content: { title, whyItMatters, sections: [{ heading, text }], example: { text }, recap: string[], referenceEntries: [{ label, text }] }, quiz: [{ question, choices: string[], explanation }] }`, `roundTextSchema`/`RoundText` `{ questions: [{ id, text, hints: string[], feedback?, simplerFeedback? }] }`, `sideQuestionTextSchema`/`SideQuestionText` `{ answer, simpler? }`, `grillSummaryTextSchema`/`GrillSummaryText` `{ overview, takeaways: [{ ideaId, takeaway }] }`. Parsing a record with its text schema picks its text out (zod strips the rest).
    - Where they sit: the Briefing piece is `session.briefing` (its summary) plus each `session.ideas[i]` plus each `session.glossary[i]`, each with its own `writtenIn`/`translations`. A Lesson, a Round and `grill.summary` carry theirs. The Ask Claude piece is a Mode's whole `sideQuestions` list, but each answer carries its own. A Lesson's text is matched by position, in the stored (shuffled) choice order, so `correctIndexes` and `chosenIndexes` hold for every version. A Round's Questions are matched by `id` and the Summary's takeaways by `ideaId`.
    - `KeyIdea.rewordedByYou?` and `GlossaryTerm.editedByYou?` exist. Nothing sets them yet (that's 05). Ideas with `addedByYou` or `rewordedByYou`, and terms with `editedByYou`, are never translated or counted.
    - `translationOfferSchema`/`TranslationOffer` `{ missingPieces, minutes }` (both positive integers). `sessionViewSchema` gains `translation: TranslationOffer | null`, between `learn` and `busy`.
    - `sharedCommandSchema` gains `{ type: "translateSession" }`.
    - `renderedFilesSchema` `{ language }` is the shape of the new `rendered.json`.
    - The reply schemas Claude gets are unchanged. They now use `glossaryTermSchema.pick({ term, definition, source })` and `grillSummaryTextSchema`, so no bookkeeping field leaks into the JSON schema. `server/claude/replySchemas.test.ts` guards this.
  - **The Translations module** (`shared/translations.ts`, pure). It defines `SessionRecords = { session, grill, learn }` and `TranslationPiece = { kind: "briefing" } | { kind: "lesson"; lessonNumber } | { kind: "round"; roundNumber } | { kind: "sideQuestions"; mode } | { kind: "summary" }`. `UnitKind` is `"briefing" | "idea" | "glossaryTerm" | "lesson" | "round" | "sideQuestion" | "summary"`, `UnitText<K>` is that kind's text type and `PieceUnit = { kind, unit }`.
    - Unit level:
      - `languageOfText(text)` is `"zh"` when the text has a Han character, else `"en"`.
      - `textOf(kind, unit)` is the original's text.
      - `languageOf(kind, unit)` is `writtenIn`, else detection over all the unit's text strings (ids skipped).
      - `hasVersionIn(kind, unit, language)` is true when the unit is in that Language, or when `translations[language]` covers every text the original has: each optional field the original has, each array item (each Hint), each id. So a Hint added after translating makes the unit missing again.
      - `shownIn(kind, unit, language)` gives each text from the translation where it has one, else from the original. The structure (which fields and items exist, every non-text value, ids) always comes from the original, and extra items in a translation are ignored. The result has no `writtenIn` or `translations`.
      - `withTranslation(unit, language, text)` returns the unit with that translation set or replaced.
      - `isLearnersOwn(pieceUnit)`.
    - Piece level:
      - `unitsOf(records, piece)` lists the translatable units of a piece, without the learner's own.
      - `allPieces(records)` lists every piece.
      - `missingPieces(records, language)` lists the pieces with at least one unit lacking a version, in translation order: Briefing, Learn's Lessons (stored order), Learn's Ask Claude, Grill's Rounds, Grill's Ask Claude, Summary. A piece the records don't have yet (no Briefing, no Summary) is never listed.
      - `translationMinutes(n)` is `ceil(n × 25 / 60)`.
      - `translationOffer(records, language)` is `TranslationOffer | null`.
    - Records level: `overlaySession`, `overlayGrill`, `overlayLearn` and `overlayRecords(records, language)`. The learner's own ideas and terms are shown as written. The overlay is never saved.
  - **Where the overlay is applied**:
    - The view: `SessionService.view` reads `language()` once and returns `{ ...overlayRecords(records, l), translation: translationOffer(records, l), busy, error }`. `createSessionService(store, handle, language)` now takes the getter. The view never carries `writtenIn` or `translations`. The view isn't republished when the Language changes; opening the page (a new events stream) gets a fresh one.
    - Prompts: `grillCommands` and `learnCommands` each have a `shown(session, progress)` helper and pass the Tutors the overlaid session (Key ideas, glossary and fresh context as seen) plus the overlaid Question, earlier Rounds, Grill for the Summary, Lessons done so far, Lesson being rewritten, its Side question, text to simplify and open Questions. Rules and saves always use the originals. `lookUpAddedIdeas` overlays the session for `findSources`.
    - Tutors no longer merge the glossary. Each step returns `newGlossaryTerms` (marked `writtenIn`), and the handler saves `mergeGlossary(session.glossary, x.newGlossaryTerms)` on the original. `Briefed.glossary` is likewise just the Briefing's terms.
    - Simplify of the Briefing now saves `withSimplerSummary(session, simpler)` (`sessions/briefing.ts`), which keeps the summary, `writtenIn` and `translations`. It used to rebuild `briefing` from the text, which would have saved shown text over the original.
    - Files: the store renders `grill/summary.md` and Learn's pages from `overlaySession`, `overlayGrill` and `overlayLearn` in `language()`. `rendered.json` in the Session folder records the Language they were last rendered in, and a missing or damaged file counts as another Language. Every save renders what it changed. If `rendered.json` names another Language, it renders all of them and rewrites it, so the files never mix Languages. `store.renderFilesInLanguage(sessionId)` re-renders when stale. `SessionService.subscribe` (opening the Session page) queues it on the Session's queue, behind running commands, so `whenIdle` waits for it. `GLOSSARY.md` stays rendered from the originals: it is for Claude's /wait-what, like its fixed text.
  - **`writtenIn` on new Claude writing**: `callStep` returns `writtenIn` (the request's `language`, so a retry and a switch mid-call keep the Language the call was made in). It is put on:
    - the Briefing (`Briefed.writtenIn`; ideas and terms marked with it)
    - each Round (the `roundBuilt` event takes `writtenIn`)
    - each Lesson (`LessonWritten.writtenIn`; `newLesson(learn, kind, ideaIds, written, createdAt)` now takes the Tutor's result)
    - each Side answer (`sideAnswer.writtenIn`)
    - the Summary (`summary.writtenIn`)
    - each new glossary term (`markedWrittenIn` in `stepCaller.ts`).
  - **`translateSession`**: refused by `sharedCommands` with `SessionRuleError("Translating isn't available yet.")` (409).
  - **How a test puts a Translation into records**: `harness.changeRecords(id, ({ session, grill, learn }) => ({ … }))` (new in `testApp.ts`). It reads the records through the store and saves them back, re-rendering files as a command would. Build the change with `withTranslation(unit, "zh", text)`, e.g. `withTranslation(lesson, "zh", lessonText)` or `withTranslation(session.briefing!, "zh", { summary: "…" })`.
  - **Tests**:
    - `shared/translations.test.ts` (16): language recorded and detected; `hasVersionIn`, including a Hint added after translating; the overlay keeping ids, sources, Quiz answers, Verdicts, quotes and Answers; no bookkeeping in the overlay; the Briefing with learner-owned ideas and terms; field fallback; the original in its own Language; missing pieces in order, mixed Sessions, a glossary entry added later, learner-owned text never counted; the estimate.
    - `server/api/translation.test.ts` (9): the view's counts; the view in both Languages; `writtenIn` on every kind of new writing; detection for old records; the grading prompt and the next Lesson's prompt from the overlay, with saves to the originals; a saved Lesson page following a switch on opening; the Summary file; `translateSession` refused.
    - `server/claude/replySchemas.test.ts` (13).
    - Changed:
      - `briefing.test.ts` now expects `writtenIn` in `session.json`.
      - `rules.test.ts` events and rounds carry `writtenIn: "en"`.
      - The web fixtures gained `translation: null`.
  - **Decisions where the spec was silent**:
    - The piece order after the Briefing.
    - Detection over all of a unit's text.
    - The view drops `writtenIn` and `translations`.
    - Prompts use the overlaid Key ideas and glossary too, not only the Claude text the spec lists.
    - `GLOSSARY.md` keeps the originals.
    - The re-render on open happens on the events stream (that is how the web app opens a Session), not on `GET /api/sessions/:id`.
  - **For 02 (translate step)**: the JSON to send and expect for each unit is its `UnitText<K>` (the `…TextSchema`s). Get the units with `unitsOf(records, piece)`, keep those where `!hasVersionIn(kind, unit, target)`, and take their originals' text with `textOf(kind, unit)`. How a Briefing's several units go into one prompt is yours to shape. The structure check can lean on the ids already in `RoundText` and `GrillSummaryText`; Lesson and Quiz items are by position.
  - **For 03 (translateSession)**:
    - Save each translated unit with `withTranslation` into the original records, then `store.write` / `writeGrill` / `writeLearn`, which re-render the files.
    - `missingPieces(records, language)` is the work list.
    - `modeOfCommand` calls `translateSession` "shared". So today the service answers its failure to the request, keeps the shown error, and no Start over cancels it (`keepsShownError`, `commandsCancelledBy` in `service.ts` / `shared/modes.ts`). It needs its own treatment.
  - **For 04 (banner)**: `view.translation` is `{ missingPieces, minutes } | null`, computed from the records in the current Language at the moment the view is built. The pieces' language is the other one (there are two).
  - **For 05**:
    - `lessonRewritten` (Regenerate, Add to this lesson) still keeps the old Lesson's `writtenIn` and `translations`. Set `writtenIn` from `LessonWritten.writtenIn` and drop `translations` there. A newer Summary already replaces the old one whole, with its own `writtenIn` and no `translations`.
    - Additions (Hint, feedback, `simpler`, `simplerFeedback`, `simplerSummary`) still go on the originals, as before.
    - The overlay takes array lengths (Hints) from the original. A Hint stored only on a translation would not show, so keep the original's `hints` the full list.
    - `mergeGlossary` dedups new terms against the originals only; compare them against the shown terms too.
    - `editGlossaryTerm` and `deleteGlossaryTerm` find the term by its original text.
    - `updateBriefing` compares the sent title and description with the original's. Once ideas are translated, the web sends the shown (translated) text, so every untouched idea would look reworded and be overwritten. Both need the lookup "in any version" from the spec.
    - New text schemas or fields go in `shared/schemas.ts`; the overlay and coverage walk any shape.
