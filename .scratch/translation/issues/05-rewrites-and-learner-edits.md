# 05: Rewrites, additions and the learner's own edits

**What to build:** Content keeps the right version as the Session goes on. Rewrites write in the current Language and drop the other version. Text Claude adds later goes on the version being shown. The learner's own rewording of Key ideas and edits to glossary entries are recorded and never translated. Spec: `.scratch/translation/spec.md` (Records; settled decisions on rewrites and the learner's words).

**Blocked by:** 01 (records and module)

**Status:** ready-for-agent

- [x] "↻ Regenerate lesson", "📘 Add to this lesson" and "📝 Summary so far" write in the current Language (`writtenIn`) and drop the piece's `translations`
- [x] Later additions (a Hint, feedback, a simpler version, a new glossary entry) are stored on the piece's current-Language version when it has one, else on the original; a version lacking a field the original has counts as missing
- [x] The Briefing edit marks reworded Key ideas `rewordedByYou`; the glossary edit marks `editedByYou`; both drop that entry's translations; the commands find an entry by the text the learner saw in any version
- [x] API-seam tests for each rule, including editing a translated glossary term and an idea reworded after translation

## Comments

- 2026-10-25: Built.
  - **Rewrites.** The `lessonRewritten` event (`server/learn/rules.ts`) now takes `writtenIn` (from `LessonWritten.writtenIn`). The rewritten Lesson takes it and drops the old Lesson's `translations`. Regenerate and Add to this lesson pass it. "Summary so far" already replaced the Summary whole with its own `writtenIn`; a test now covers it.
  - **Additions** (`withAddedText(kind, before, after, language)` in `shared/translations.ts`). The rules still make the addition on the original (`after`). The handler then passes before and after through `withAddedText`:
    - The original is in the Language: the addition stays there.
    - The unit has a whole Translation into the Language: that Translation becomes the original, with the addition (`writtenIn` = the Language), and the old original becomes the Translation into its own Language. *Decision where the spec was silent:* the overlay and the rules (Hint count, closed Questions, simplify) take their structure from the original, so the addition has to be on the original to be shown and counted. Swapping the versions puts it on "the current-Language version" and leaves the other version short of it, so that version counts as missing.
    - Otherwise (no version in the Language): the addition goes on the original, and `writtenIn` is pinned to the language it was in, so Han detection can't flip an old record because of a Chinese Hint.
    - Every other version keeps only the texts whose original is unchanged (`stillTranslates`). It lacks the addition, and any text the addition replaced (an older `simplerSummary`, `simpler` or `simplerFeedback`), so it counts as missing. A version that no longer parses as the unit's text shape is dropped.
    - A unit whose text didn't change is returned untouched.
    - Used by: Grill's answer, hint, giveUp and simplify (through `grillWithAddedText(before, after, language)`, which matches Rounds by number and Ask Claude answers by index); Learn's simplify of an Ask Claude answer; the Briefing's simplify (`withSimplerSummary(session, simpler, language)` in `sessions/briefing.ts`).
    - The Language is the one the handler read when it built the prompt (`shown(...)` now returns `language`). Grade, hint, explain and simplify don't return `writtenIn` (that's `server/claude/**`, ticket 02's area). If they ever do, use theirs.
  - **New glossary entries.** `glossaryWith(glossary, added)` in `sessions/briefing.ts` leaves out a new term the glossary already has in any version, then calls `mergeGlossary`. Every handler (and `writeBriefing`) uses it now. `stepCaller.ts`'s `mergeGlossary` is unchanged, and only `glossaryWith` calls it.
  - **The learner's edits** (`server/sessions/sharedCommands.ts`). `shownTexts(kind, unit)` in the module gives the unit's text as it is shown in each Language, the original's among them.
    - `editGlossaryTerm` and `deleteGlossaryTerm` find the entry by its term in any version. The "already in the glossary" check also compares every version of the other entries.
    - An edit saves the learner's text on the original with `editedByYou: true`, and drops `translations` and `writtenIn` (it isn't Claude's writing any more; `addedByYou` ideas never had them either). The source is kept.
    - An edit equal to a version the entry already shows (term and definition both) saves nothing, so it stays Claude's entry.
    - `updateBriefing`: an idea sent as any of its shown versions (trimmed) stays exactly as stored. Claude's idea reworded keeps its id and sources, gets `rewordedByYou: true`, and drops `translations` and `writtenIn`. A reworded added idea is handled as before.
  - **Tests.**
    - `server/api/translationRewrites.test.ts` (14): Regenerate, Add to this lesson, Summary so far; a Hint then feedback on a translated Round (English then offered); a Hint on an untranslated Round; an Ask Claude simpler version; the Briefing's simpler summary replacing an older translated one; a new term deduped against a translated term; editing a glossary entry by its translated term, saving it unchanged, deleting it, and a clash with another entry's translation; an idea reworded after translation; an idea reworded in its own Language.
    - `shared/translations.test.ts` (+4): `withAddedText` in each case.
    - Changed:
      - `round1`, `sideQuestions` and `startOver` tests now expect `rewordedByYou` / `editedByYou` on the edited entries.
      - In `translation.test.ts` ("give Claude the Question as the learner saw it"), the Round's Chinese version now holds the feedback and is the original; the English text sits in `translations.en`.
  - **For 03 (translateSession):**
    - After an addition, a unit's original may be the Chinese one, with the English kept as a Translation that lacks the addition. `missingPieces` lists it as usual. Translating it from `textOf` (the original) and saving with `withTranslation` replaces that short Translation whole.
    - The view isn't republished on a Language switch (see 01), so tests read the view again after `setLanguage`.
  - **For 04 (web):** the Briefing edit may send Key ideas as shown (translated). The server treats an unchanged shown version as untouched. Glossary edit and delete may name the term as shown.
