# 06: The app's own text in Chinese: Grill screens

**What to build:** With 中文 selected, Grill's own screens are in Chinese: the Round (QuestionCard, hints, give up, submit, Next round, Final round notices, Key ideas panel and pills, "📘 Learn this") and the Summary screen. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text).

**Blocked by:** 04 (strings module and Language context)

**Status:** ready-for-agent

- [x] RoundScreen, QuestionCard, Feedback, the Key ideas panel / dropdown and its idea rows, SummaryScreen, and any other Grill-only component
- [x] Use the shared Level / Verdict / Status names and location labels from ticket 04 (Grill-only components that show them)
- [x] Strings live only in the Grill area of the strings module
- [x] No user-facing English left inline in Grill-only components
- [x] Component tests: representative Chinese labels on a Round with an open and a closed Question, and on the Summary; existing English tests unchanged

## Comments

- 2026-10-25: Built.
  - **Strings**: everything is in `codes/shared/strings/grill.ts`, grouped by component (RoundScreen, QuestionCard, Feedback, SummaryScreen). The Grill-only components are just those four: the Key ideas panel and its toggle live inside `RoundScreen`, the "📘 Learn this" links and the Answer echo inside `QuestionCard`. Every English string is unchanged, so the English output and the existing tests are the same.
  - **Shared labels used**: `RoundScreen`'s idea rows take their `aria-label` from `labels.statusNames` and their tooltip's locations from `labels.locationLabel`. The Summary's Key ideas list shows `labels.statusNames` · `labels.levelNames` (it used the prompt `levelNames` from `shared/levels.ts` before; the English is identical). `RoundScreen` no longer imports `locationLabel` from `shared/locations.ts`, and `SummaryScreen` no longer imports `levelNames`.
  - **Not mine, still English in Grill screens until ticket 05 merges**: `VerdictBadge`, `LevelTag` and `LevelBar`'s tooltip (`components/levels.tsx`), `SessionTopBar`, `SideQuestions`, `SimplerText`, `ErrorBanner`, `GlossaryList`, `SourceLink`, `StartOverButton`. The busy messages under a Question and on the Summary come from the server (ticket 08). My tests assert only the Grill strings, so they pass before and after 05.
  - **Decisions where the spec was silent**:
    - Labels followed at once by Claude's text (`ideasLabel`, `hintLabel`, `learnThisIdea`, `sideQuestionWasHint`) carry their own trailing space in English and none in Chinese, which ends in a full-width colon or bracket. The JSX no longer puts a space after them. `correctWithHint` carries its leading space the same way.
    - The idea titles of a Question testing several are joined with `ideaSeparator`: `, ` in English, `、` in Chinese.
    - Chinese wording: Round 第 N 轮, Question 第 N 题, Final round 最终轮, Key ideas 关键概念 (matching 04's 关键概念一览), Hint 提示, Give up 我不知道, Summary so far 目前的总结, Finished 已完成, Directions 学习方向, Side questions 附带问题, Glossary 术语表, Session 会话 (＋ 新建会话, ⧉ 复制为新会话). Tickets 05 and 07 may want the same words for the same things (e.g. 05's "⧉ Copy as new session" in the top bar, "Glossary" headings, the side questions' heading).
    - "⧉ Copy as new session" and "＋ New session" on the Finished Summary are Grill strings (`copyAsNewSession`, `newSession`), since `SummaryScreen` is Grill-only; 05 may have its own copies in `shell`/`home`.
  - **Tests** (all in Chinese through `<LanguageProvider initial="zh">`):
    - `web/src/screens/RoundScreen.test.tsx` (4): an open Question's number, idea, Hint, answer box, Hint / I don't know / Submit buttons and Hint tooltip; a closed Question's ideas list, the "with a hint" note, the "📘 Learn this" links (named and unnamed) and a Give up's echo; the Round heading, Summary so far button and tooltip, Key ideas toggle and panel heading, an idea's tooltip with a Chinese location, Status `aria-label`s, the Glossary heading and Next round; the step into a Final round and a Final round's tag and rule.
    - `web/src/screens/SummaryScreen.test.tsx` (2): the Finished Summary's heading, actions, every section heading, (none), Status · Level, a mistake's "第 1 轮，第 1 题", a history line, a Question number, the hints count, "not answered yet" and a Side question's hint note; the Summary so far's back button, the unwritten Summary and its button, and "None." on empty lists.
  - **Not checked in the running app**: the brief says not to start the server.
