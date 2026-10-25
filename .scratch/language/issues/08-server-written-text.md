# 08: Server-written text in Chinese

**What to build:** With 中文 selected, the text the server writes itself is in Chinese: busy messages ("Writing your lesson…", "Grading…"), the Summary file `grill/summary.md`, and the saved Lesson pages and reference sheets (fixed headings, footer, `lang="zh-CN"`). All of these follow the Language at the time they are rendered. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text; App-written files follow the Language at the time they are rendered).

**Blocked by:** 01 (the Language getter), 04 (strings module, shared Level / Verdict / location labels and reference sheet titles)

**Status:** ready-for-agent

- [x] Busy messages in the Briefing, Grill and Learn commands use the server-written strings for the current Language
- [x] Summary file: headings, fixed phrases ("Your answer", "Correction", "I don't know", "not answered yet"…), Status / Level / Verdict names and location labels in the current Language
- [x] Saved Lesson pages and reference sheets: fixed headings ("Connects", "Builds on", "✚ added from your question", "Example", "Recap", "Quiz", "(select all that apply)", "Show answer", "Reference", "Review lesson N"), footer, reference sheet titles, and `lang` in the current Language
- [x] Error messages stay English (spec), except the Session name rules done in 05
- [x] API-seam tests: after switching to Chinese, a busy message, the Summary file and a saved Lesson page come out in Chinese with `lang="zh-CN"`; English output unchanged

## Comments

- 2026-10-25: Built.
  - **Strings** (`shared/strings/server.ts`): `busy` (every `setBusy` message), `summary` (only what the Summary file has and the Summary screen doesn't: "**Question:**", "**Your answer:**", "**Correction:**", "_Source_:", the idea standing line and takeaway, the history's "**Q1** (Level · ideas): …" and "Answer: …", per-idea Verdicts, "N hints", "No terms yet.", "No rounds yet."), `learnPages` (only what the saved pages have and the Learn screen doesn't: "Show answer", "Reference: ", "Lesson N", "Review lesson N: …") and `ideaSeparator` (`, ` / `、`, for a Review lesson section's ideas). Values with something in them are functions. Where Chinese punctuation differs (full-width colons and brackets, no space after them), the function owns the whole fragment, Markdown bold included, e.g. `question: (text) => "**问题：** " + text`.
  - **Shared with the screens, so the files match the app**: the Summary file's headings and the phrases the Summary screen also shows (title suffix, Directions, (none), Overview, Key ideas, Mistakes and corrections, None., Glossary, Question and answer history, Side questions, "Round 1, Q2", the Round line, "— I don't know —", "— not answered yet —", the Hint note, the idea separator) come straight from ticket 06's `grillStrings` (`stringsFor(language).grill`): 学习方向, 附带问题, 第 1 轮，第 2 题, —— 我不知道 ——, —— 尚未作答 ——…. The saved pages' Builds on / Connects / ✚ added pill / Example / Recap / Quiz / (select all that apply) come from ticket 07's `learnStrings` (`.learn.lesson` and `.learn.quiz`): 基于： / 关联： / 例子 / 小结 / 测验 / （多选，选出所有正确项）. Reference sheet titles come from `labels.referenceSheetTitles`, citation labels from `labels.locationLabel`, Status / Level / Verdict names from `labels`. `lessonDocuments.ts` no longer reads `referenceSheets[].title` or `locationLabel` from `shared/locations`, and `markdown.ts` no longer reads `levelNames` / `verdictLabels` from `shared/levels.ts` (all kept, as 04 asked). Every English value read this way is the same text the files had, so English output is unchanged.
  - **Where the Language is read**: `createSessionStore(…, language)` reads the getter each time it renders `grill/summary.md` (`renderSummaryFile(…, language)`) or Learn's pages (`renderLearnFiles(…, language)`), so they follow the Language from the next write on. `createGrillCommands` / `createLearnCommands` take the getter as a third argument, and `writeBriefing` / `lookUpAddedIdeas` as their last; each reads it when it sets the busy message. `app.ts` passes `settings.language` to all of them.
  - **Decisions where the spec was silent**:
    - The Summary file keeps its own location format (`water.pdf, page 4`, full file name, heading without `§`), which differs from the app's `water, p.4`, so English stays byte-identical. Chinese uses the same words as the shared labels: `water.pdf，第 4 页`.
    - `GLOSSARY.md` stays English: it is written for Claude (`/wait-what`), not the learner.
    - The app name "Learn & Grill" in the pages' footer stays untranslated (as 04 kept "Tutors").
    - Chinese wording of my own strings: **问题：** / **你的回答：** / **纠正：** / _来源_：, 回答：, N 条提示 (as 06's hint count), 还没有术语。, 还没有轮次。, Show answer 显示答案, Reference 参考：, Lesson N 第 N 课, Review lesson N 复习课 N：…; busy messages like 正在评分…, 正在写你的课…, 正在出下一轮题….
  - **Tests**:
    - `server/api/serverText.test.ts` (new, 6): with 中文, busy messages in Grill (grading), the Briefing and Learn (lesson); the whole Summary file in Chinese (exact text: headings, phrases, Status / Level / Verdict names, hints, a Hint side answer, locations); the Summary file following the Language at each Grill write, back to the old English; a saved Lesson page and the Key ideas sheet in Chinese with `lang="zh-CN"`, Chinese citations, footer and sheet title; pages following the Language at each Learn write.
    - `server/learn/lessonDocuments.test.ts` (+1): a Review lesson page in Chinese (Builds on, Connects with `、`, the added pill, a slide citation, both sheet links) and its 复习课 heading on How it all fits together. The existing calls pass `"en"`.
    - English output is guarded by the existing tests, unchanged (`finalRounds.test.ts` checks the whole English Summary file).
  - **Not done here (web)**: `SessionPage.tsx`'s fallback "Reading documents…", shown before the first busy view arrives, is 05's (07 did Learn's as `learn.readingDocuments`).
