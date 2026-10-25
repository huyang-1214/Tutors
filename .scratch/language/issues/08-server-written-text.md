# 08: Server-written text in Chinese

**What to build:** With 中文 selected, the text the server writes itself is in Chinese: busy messages ("Writing your lesson…", "Grading…"), the Summary file `grill/summary.md`, and the saved Lesson pages and reference sheets (fixed headings, footer, `lang="zh-CN"`). All of these follow the Language at the time they are rendered. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text; App-written files follow the Language at the time they are rendered).

**Blocked by:** 01 (the Language getter), 04 (strings module, shared Level / Verdict / location labels and reference sheet titles)

**Status:** ready-for-agent

- [ ] Busy messages in the Briefing, Grill and Learn commands use the server-written strings for the current Language
- [ ] Summary file: headings, fixed phrases ("Your answer", "Correction", "I don't know", "not answered yet"…), Status / Level / Verdict names and location labels in the current Language
- [ ] Saved Lesson pages and reference sheets: fixed headings ("Connects", "Builds on", "✚ added from your question", "Example", "Recap", "Quiz", "(select all that apply)", "Show answer", "Reference", "Review lesson N"), footer, reference sheet titles, and `lang` in the current Language
- [ ] Error messages stay English (spec), except the Session name rules done in 05
- [ ] API-seam tests: after switching to Chinese, a busy message, the Summary file and a saved Lesson page come out in Chinese with `lang="zh-CN"`; English output unchanged

## Comments
