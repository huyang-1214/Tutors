# 01: Translation records and the "which version" module

**What to build:** Records can hold Translations beside their originals, and one pure module decides which version of each piece is shown. The Session view, prompts, saved Lesson pages, reference sheets and the Summary file all use the current Language's version when there is one. The view also says how many pieces are missing in the current Language. Nothing translates yet; tests put Translations into records directly. Spec: `.scratch/translation/spec.md` (Records; One module for "which version"; settled decisions on saved files and prompts).

**Blocked by:** none (built on the `language` branch)

**Status:** ready-for-agent

- [ ] Schemas: optional `writtenIn` and `translations` on each piece (the Briefing with its Key ideas and glossary entries, each Lesson, each Round, each Ask Claude answer, the Summary); optional `rewordedByYou` on Key ideas and `editedByYou` on glossary entries; old records load unchanged
- [ ] New Claude writing records `writtenIn` = the Language at the time
- [ ] Translations module: a piece's language (recorded, else Han detection); has-version-in; overlay in a Language (text from the translation, everything else from the original); missing pieces in a Language in translation order (Briefing first); estimate (pieces × ~25 s, rounded up to minutes); learner-owned text (Answers, Directions, Notes, questions asked, ideas added/reworded, glossary entries edited) never counts as missing
- [ ] The Session view is the overlay in the current Language and carries `translation: { missingPieces, minutes } | null`
- [ ] Prompts that include earlier Claude text are built from the overlay; commands still save to the original records
- [ ] Saved pages and the Summary file render from the overlay; the store remembers the Language they were rendered in and re-renders them when a Session is opened in the other one
- [ ] The `translateSession` command added to the shared command schema (handler comes in 03; until then it is refused as "not available yet" or left unrouted, as fits)
- [ ] Unit tests for the module; API-seam tests for the view, prompts, a saved page and the Summary file with hand-made Translations

## Comments
