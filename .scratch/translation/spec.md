# Spec: Translation of a Session's content

Status: ready-for-agent

Builds on the Language Setting (`.scratch/language/spec.md`, branch `language`). Decision record: `docs/adr/0005-translations-kept-beside-originals.md`.

## Problem Statement

The Language Setting changes what Claude writes from then on, but everything already written keeps its language. A learner who studied a Session in English and switches to 中文 (or the other way round) sees old Lessons, Quizzes, Rounds, feedback and the Summary in the language they no longer want, mixed with new content in the one they do. The only way out today is "↻ Regenerate lesson", one Lesson at a time, and there is nothing at all for the Briefing, Grill's Rounds, Ask Claude answers or the Summary.

## Solution

Each piece of a Session that Claude wrote can have a **Translation** in the other Language, kept beside the original. The app shows each piece in the current Language when it has a version in it, and in its original otherwise.

When the learner opens a Session (in either Mode) that has pieces not in the current Language, a slim banner offers: "Parts of this Session are in English. Translate them into 中文? (14 pieces, about 6 minutes) [Translate] [Not now]". Translating runs Claude piece by piece with visible progress; each piece appears translated as soon as it is done. Afterwards, switching the Language back and forth is instant and free. Later pieces written in one Language are offered for translation the same way, and only those are translated.

Quotes from the Documents, maths, and the learner's own words are never translated. Saved Lesson pages, reference sheets and the Summary file follow the current Language too.

## User Stories

1. As a learner who switched to 中文, I want to be offered a translation of a Session's older English content when I open it, so that I can study it all in Chinese.
2. As a learner, I want the offer to say how many pieces and roughly how long it takes, so that I can decide whether now is a good time.
3. As a learner, I want "Not now" to hide the offer until I next open the Session, so that it doesn't nag me while I study.
4. As a learner, I want nothing translated unless I accept, so that Sessions I never reopen cost me nothing.
5. As a learner, I want the offer in both Learn and Grill, so that I see it wherever I open the Session.
6. As a learner, I want to see progress while translating ("Translating 3 of 14…"), so that I know it is working.
7. As a learner, I want each piece to appear translated as soon as it's done, so that I can start reading before the whole Session finishes.
8. As a learner, I want to be able to leave the page during a translation and come back, so that a long translation doesn't trap me.
9. As a learner, I want a failed or interrupted translation to keep what's done and let me Retry the rest, so that nothing is lost or paid for twice.
10. As a learner, I want the Briefing summary, Key ideas and glossary translated, so that the Session's overview is in my language.
11. As a learner, I want every Lesson and Review lesson translated with its Quiz, so that I can re-read and redo them in my language.
12. As a learner, I want my Quiz answers kept after translation, so that I don't have to redo Quizzes I already did.
13. As a learner, I want Grill's Questions, Hints and feedback translated, so that my Round history reads in my language.
14. As a learner, I want my own Answers left exactly as I wrote them, so that my record shows what I actually said.
15. As a learner, I want Ask Claude answers and their simpler versions translated, but my questions left as I asked them, so that the record stays honest.
16. As a learner, I want the Summary's overview and takeaways translated, so that my record is in my language.
17. As a learner, I want quotes from my Documents left word for word, so that I can still find them on the page.
18. As a learner, I want maths left exactly as it was, so that formulas don't break.
19. As a learner, I want my Directions, Notes for Claude, the Key ideas I added or reworded, and the glossary entries I edited left as I wrote them, so that my own words are never changed behind my back.
20. As a learner, I want the translated glossary to use the same terms as the translated Lessons, so that "复利" means the same thing everywhere.
21. As a learner reading Chinese about English Documents, I want translated terms to carry the Documents' own term in brackets the first time, as new Chinese content does, so that I can find them in the Documents.
22. As a learner, I want switching the Language back after translating to be instant and free, so that I can move between languages as I like.
23. As a learner who kept studying after translating, I want only the new pieces offered next time, so that I don't pay for the same translation twice.
24. As a learner whose Session mixes languages from before this feature, I want each piece judged by its own language, so that only the pieces that need it are translated.
25. As a learner, I want translation to work from Chinese to English as well as from English to Chinese, so that the Language Setting works both ways.
26. As a learner, I want saved Lesson pages, reference sheets and the Summary file in the current Language, so that the files I keep match the app.
27. As a learner, I want Claude to see the version of a Question or Lesson I was looking at when it grades or rewrites, so that my Answer matches the Question as I saw it.
28. As a learner, I want "↻ Regenerate lesson" and "📘 Add to this lesson" to write in the current Language and drop the out-of-date other version, so that I never see a stale translation.
29. As a learner, I want switching the Language during a translation to stop it after the current piece, keeping what's done, so that a switch never wastes work.
30. As a learner, I want Start over to drop that Mode's Translations with its progress but keep the Briefing's, so that Start over behaves as it always has.
31. As a learner, I want Copy to start without Translations, and Delete/Restore to keep them, so that they follow the rest of the Session.
32. As a learner, I want translation to use the Session's model, so that quality matches the rest of the Session.
33. As a learner, I want translation kept out of Learn's and Grill's Claude conversations, so that it doesn't crowd their context.
34. As a learner trying the app with fake Claude, I want fake translations marked "[中文]" or "[EN]", so that I can click through without spending my subscription.

## Implementation Decisions

### Settled in the grilling

- Translations are kept beside the originals; the app shows the current Language's version, else the original (ADR 0005).
- Translation happens only on request: a banner offers it when a Session with pieces not in the current Language is opened; "Not now" hides it until the Session is next opened. Symmetric between English and Chinese.
- Pieces: the Briefing (summary, its simpler version, Claude-written Key ideas, and glossary entries), each Lesson or Review lesson with its Quiz, each Round with its Questions' text, Hints, feedback and simpler feedback, each Mode's Ask Claude answers with their simpler versions, and Grill's Summary (overview and takeaways). One Claude call per piece. The Briefing goes first, and its translated glossary is given to every later piece.
- Never translated: quotes from the Documents, maths (`$…$`, `$$…$$`), the learner's Answers, Directions, Notes for Claude, Ask Claude questions, Key ideas added or (from now on) reworded by the learner, glossary entries (from now on) edited by the learner. Edits made before this feature are not recorded and are translated like Claude's text.
- Each piece records the Language it was written in from now on; a piece without the record counts as Chinese if its text contains a Han character, else English.
- Only pieces without a version in the current Language are offered and translated.
- Translation runs as one-off Claude calls on the Session's model, outside both Modes' Claude conversations. It follows the Language instruction's rules (Documents' term in brackets on first use; quotes exact).
- Each translated piece is checked before it is saved: same structure (ids, number and order of sections, Quiz questions and choices, correct-answer positions, Verdicts, takeaway ideas), every quote unchanged, every maths expression unchanged. A failed check gets one retry; a piece failing twice stays untranslated and the rest carry on; Retry later translates whatever is still missing.
- Progress shows as the busy message ("Translating 3 of 14…"); each piece is saved as soon as it passes; buttons that need Claude are disabled as for any Claude work; the learner may leave and come back.
- Switching the Language during a translation stops it after the piece in progress; finished pieces are kept.
- Saved Lesson pages, reference sheets and the Summary file follow the current Language: each piece uses its current-Language version, else its original. They are re-rendered when a piece is translated and when a Session is opened whose files were last rendered in the other Language.
- Prompts that include earlier Claude text (grading's Question, Lessons done so far, the Lesson being rewritten, earlier Questions on an idea) use the current Language's version where one exists.
- A rewrite ("↻ Regenerate lesson", "📘 Add to this lesson", "📝 Summary so far") writes in the current Language and drops the piece's other version.
- Start over drops that Mode's Translations with its progress (the Briefing's stay). Copy copies none. Delete and Restore keep them.
- Fake Claude translates by prefixing "[中文] " or "[EN] " to each text, leaving quotes and maths untouched.

### Records

- Each translatable piece record gains `writtenIn` (optional Language) and `translations` (optional map from Language to that piece's translatable text, in the same shape as the original's text fields). Pieces: the Briefing (with the Key ideas and glossary entries inside it), each Lesson, each Round, each Mode's Ask Claude list (per answer), and the Summary.
- Key ideas gain `rewordedByYou`, glossary entries gain `editedByYou`, set by the Briefing edit and the glossary edit commands from now on; such entries are never translated.
- Text Claude adds to an existing piece later (a Hint, feedback, a simpler version, a new glossary entry) is written in the Language of its call (the current Language when the call was made), and both versions of the piece are always kept. When the piece's original is in that Language, or the piece has no version in it, the addition goes on the original. When the piece's version in that Language is its Translation, that version becomes the piece's base (its original), with the addition, and the old original becomes its Translation into its own Language; that Translation lacks the addition, so it counts as missing. A piece whose version in a Language lacks a field its original has counts as missing in that Language, so the next offer includes it.
- Glossary entries and Key ideas are looked up by the commands that edit them in any version, so editing what the learner sees (a translated term) works; the edit replaces the original with the learner's text, marks it as theirs, and drops its translations.
- Records written before this feature load unchanged: every new field is optional.

### One module for "which version"

- A pure **Translations** module owns: the language of a piece (`writtenIn` or detection), whether it has a version in a Language, the overlay of a piece in a Language (its text from the translation when present, else the original; everything else — ids, indexes, Quiz answers, Verdicts, quotes, sources — always from the original), the list of pieces missing in a Language in translation order, and the estimate (pieces × about 25 seconds, rounded up to minutes).
- The Session view sent to the web app is the overlay in the current Language, so screens stay unchanged; the view also carries `translation: { missingPieces, minutes } | null` for the banner.
- Prompts, saved pages and the Summary file are built from the overlay; commands always save to the original records (and to translations only through the translate command or the addition rule above).

### The translate step and command

- A **translate** step in the Claude layer: per piece kind, a prompt with the target Language, the Directions, the translated glossary so far (term pairs), and the piece's translatable text as JSON; a reply schema of the same JSON shape; the checks above. It runs without a Claude conversation (no resume, no conversation id saved) on the Session's model, with short translation instructions plus the Language instruction for the target Language.
- A shared Session command **translateSession** (no arguments, translates into the current Language): refused when nothing is missing; busy message with progress; translates the missing pieces in order, saving each; reads the Language before each piece and stops if it changed; ends with an error naming the pieces that failed (with Retry re-sending the command) or none. Start over cancels it like any running command of that Mode (the Briefing piece, being shared, is cancelled by either Mode's Start over only while it is the piece in progress).

### Web

- A **TranslationBanner** at the top of the Session page in both Modes, shown when `view.translation` is not null and no translation is running; "Translate" sends `translateSession`; "Not now" hides it for this visit to the Session. Its text in both Languages (strings module, shell area).
- No other screen changes: they render the overlaid view.

## Testing Decisions

- Test behaviour at the existing seams; no new seams.
- **Unit tests** for the Translations module: language of a piece (recorded and detected), overlay (text replaced, structure and answers kept), missing pieces in order (Briefing first, mixed Sessions, additions after translation), estimate. Prior art: `shared/lessonProgress.test.ts`, `server/learn/rules.test.ts`.
- **Unit tests** for the translation checks: structure, quotes, maths, each rejecting its own fault. Prior art: the Learn tutor's quiz and review checks.
- **API seam** (test app with the scripted runner; fake Claude's marker translations or scripted replies): the view's `translation` counts; `translateSession` translating a whole Session piece by piece with progress and the Briefing first; the view, a saved Lesson page and the Summary file showing translations; Quiz answers kept; learner's Answers, Directions, Notes and quotes untouched; a piece failing twice left untranslated with an error and Retry translating only it; switching the Language mid-run stopping after the current piece; only new pieces offered after more study; a rewrite dropping the other version; prompts using the current Language's version; edits marking `rewordedByYou` / `editedByYou`; Start over, Copy, Delete/Restore. Prior art: `server/api/language.test.ts`, `serverText.test.ts`, `regenerate.test.ts`.
- **Component tests** (jsdom): the banner (shown, counts, Translate sends the command, Not now hides it, hidden while busy), in English and Chinese. Prior art: the busy-rule and SessionPage tests, `renderInChinese`.
- **Live** (opt-in): one Lesson translated into Chinese on real Claude passes the checks.

## Out of Scope

- Translating every Session automatically on switch, or in the background.
- Languages beyond English and Simplified Chinese.
- Translating the Documents themselves, quotes, or the learner's own words.
- Editing a Translation by hand.
- Translating Claude's conversation history.
- Showing both versions side by side.

## Further Notes

- The translation instructions are new text written by the implementer of the translate step, in the style of the existing instruction files, and recorded in its ticket.
- The Language Setting must be merged first (or this built on the `language` branch).
- Domain words: **Translation** and the updated **Language** are in `GLOSSARY.md`.
