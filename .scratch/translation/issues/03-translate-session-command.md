# 03: The translateSession command

**What to build:** "Translate" translates every piece of the Session missing in the current Language, the Briefing first, saving each as it passes, with "Translating 3 of 14…" as the busy message. Switching the Language stops it after the piece in progress. A piece that fails twice is left untranslated, and Retry translates only what's still missing. Start over, Copy, Delete and Restore treat Translations like the rest of what they act on. Spec: `.scratch/translation/spec.md` (The translate step and command; settled decisions).

**Blocked by:** 01 (records and module), 02 (the translate step)

**Status:** ready-for-agent

- [ ] `translateSession` handler: refused when nothing is missing; busy message with progress in the current Language (server strings); pieces in order; each saved as soon as it passes; the translated glossary passed to later pieces
- [ ] Reads the Language before each piece and stops if it changed; finished pieces kept
- [ ] Failed pieces: the rest carry on; the command ends with an error naming them; Retry re-sends it and translates only what's missing
- [ ] Saved pages and the Summary file re-rendered as pieces are translated
- [ ] Start over drops that Mode's Translations with its progress (Briefing's kept) and cancels a running translation; Copy copies none; Delete and Restore keep them
- [ ] API-seam tests: whole Session translated with progress; Quiz answers, Answers, Directions, Notes and quotes untouched; failure and Retry; Language switch mid-run; only new pieces after more study; Start over / Copy / Restore

## Comments
