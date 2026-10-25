# 03: Chinese text in checks, matching and fonts

**What to build:** The app's own handling of text works for Chinese: Quiz choice and Lesson word counts count Han characters, glossary terms in Chinese are underlined with their tooltip inside Chinese text (in the app and on saved pages), the source viewer finds a Chinese quote even across a line break in the extracted text, and Chinese is shown in Chinese fonts. Spec: `.scratch/language/spec.md` (Implementation Decisions: Chinese text in the app's own checks).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Shared word counter: each Han character is one word, each run of other non-space characters is one; the Quiz equal-choice-length soft check and the Lesson word-count soft checks use it (English results unchanged)
- [ ] Glossary matching: a term containing Han characters matches anywhere, without letter-boundary lookarounds; Latin terms keep today's boundaries; longer terms still win; both HTML and MathML outputs
- [ ] Quote finding in the source viewer: optional whitespace between adjacent Han characters, besides whitespace matching any whitespace
- [ ] Fonts: Chinese fallbacks in the app's sans-serif stack (Microsoft YaHei, PingFang SC, Noto Sans SC) and the saved pages' serif stack (Noto Serif SC, Source Han Serif SC, SimSun)
- [ ] Unit tests: word counter (English, Chinese, mixed); glossary matching with a Chinese term inside Chinese text and a Latin term inside Chinese text; quote matching across a line break; a Learn soft-check retry triggered by unequal Chinese choices (API seam)
- [ ] Session names: a test that a Chinese name is accepted (the rules already allow `\p{L}`)

## Comments
