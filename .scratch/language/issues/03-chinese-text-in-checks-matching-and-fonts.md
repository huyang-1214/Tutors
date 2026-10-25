# 03: Chinese text in checks, matching and fonts

**What to build:** The app's own handling of text works for Chinese: Quiz choice and Lesson word counts count Han characters, glossary terms in Chinese are underlined with their tooltip inside Chinese text (in the app and on saved pages), the source viewer finds a Chinese quote even across a line break in the extracted text, and Chinese is shown in Chinese fonts. Spec: `.scratch/language/spec.md` (Implementation Decisions: Chinese text in the app's own checks).

**Blocked by:** none

**Status:** ready-for-agent

- [x] Shared word counter: each Han character is one word, each run of other non-space characters is one; the Quiz equal-choice-length soft check and the Lesson word-count soft checks use it (English results unchanged)
- [x] Glossary matching: a term containing Han characters matches anywhere, without letter-boundary lookarounds; Latin terms keep today's boundaries; longer terms still win; both HTML and MathML outputs
- [x] Quote finding in the source viewer: optional whitespace between adjacent Han characters, besides whitespace matching any whitespace
- [x] Fonts: Chinese fallbacks in the app's sans-serif stack (Microsoft YaHei, PingFang SC, Noto Sans SC) and the saved pages' serif stack (Noto Serif SC, Source Han Serif SC, SimSun)
- [x] Unit tests: word counter (English, Chinese, mixed); glossary matching with a Chinese term inside Chinese text and a Latin term inside Chinese text; quote matching across a line break; a Learn soft-check retry triggered by unequal Chinese choices (API seam)
- [x] Session names: a test that a Chinese name is accepted (the rules already allow `\p{L}`)

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Word counter**: `shared/words.ts` `countWords(text)`, one regex `/\p{Script=Han}|[^\s\p{Script=Han}]+/gu`. `choiceWordsProblem` in `learnTutor.ts` is the only word-count soft check (it runs for Lessons, Review lessons and Add to this lesson), and now uses it. English counts are as before (`split(/\s+/)` of the trimmed text), and the retry message is unchanged.
    - Decision (as the spec says, read literally): Chinese punctuation is not Han, so each mark such as "，" or "。" counts as one word of its own. Choices that differ only in punctuation can get one soft retry. That is harmless, since a soft check asks once and then accepts.
  - **Glossary matching** (`shared/lessonMarkup.ts`, new `termPattern`): a term with any Han character in it matches anywhere. It keeps only the guard that stops a match from starting inside `&…;` or a parked piece.
    - Decision where the spec was silent: a Latin term's word boundary no longer counts Han characters as letters (regex `v` flag, `[[\p{L}\p{N}_]--\p{Script=Han}]`). So "DNA" is marked in "细胞里的DNA很长", while "cycle" is still not marked in "bicycle", next to Chinese or not. With today's boundaries a Latin term written against Chinese, as Chinese text usually writes it, would never match.
    - Longer terms still win; tested with Chinese terms.
  - **Quote finding**: `findPassage` moved out of `SourceViewer.tsx` into `web/src/findPassage.ts`, so it can be unit-tested, with no change in behaviour except the following:
    - Between two Han characters, whitespace is optional. This holds inside a word of the quote, and also where the quote itself has a space between Han characters.
    - Whitespace between Latin words is still required.
    - The patterns now use the `u` flag.
  - **Fonts**: `web/src/styles.css` `:root` and `server/learn/lesson.css` `body` gain the fallbacks the spec names, after the Latin fonts, so English text looks the same. The `lang` attributes (`zh-CN`) are not in this ticket. They need the Language, which tickets 04 (web) and 08 (saved pages) have.
  - **Tests**: `shared/words.test.ts` (7); `shared/lessonMarkup.test.ts` +6 (a Chinese term in Chinese text and a Latin term against Chinese, each in HTML and MathML; a longer Chinese term winning; "bicycle" next to Chinese); `web/src/findPassage.test.ts` (4); `server/api/lesson.test.ts` +2 (unequal Chinese choices get the soft retry "5, 1, 6 words"; equal ones are accepted the first time); `server/api/sessions.test.ts` +1 (the Chinese name "水循环 第1周" makes its folder).
