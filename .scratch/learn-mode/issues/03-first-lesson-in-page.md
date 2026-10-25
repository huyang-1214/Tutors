# 03: First Lesson, in the page

**What to build:** "Start learning →" writes the first Lesson ("⏳ Writing your lesson… (usually 30–70 seconds)") and the LearnScreen shows it in-page: "Builds on:", title, why it matters, sections with source links, example and recap, rendered through the safe renderer's new block mode. The Quiz is shown (read-only until 05). Spec: `.scratch/learn-mode/spec.md` (slice 19 in-page part; Learn rules: Accept, Lesson prompt; Safe renderer); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (lesson), UI per 04-UI.md (LearnScreen, LessonView).

**Blocked by:** 02 (Start with Learn and the shared Briefing)

**Status:** ready-for-agent

- [ ] Lesson reply schema per guide §3.6 (sections 1–6, recap 2–5, quiz 2–4 of choices 3–5, +G); hard quiz check and soft word-count check; glossary merged
- [ ] Lesson prompt copied exactly: directions, all idea lines, "Lessons done so far" (Lessons written), Grill statuses (or "Grill hasn't questioned the learner yet."), the idea and its source locations, glossary line
- [ ] `learnAcceptBriefing` writes the first Lesson for `ideaId` or the first pick; a Lesson failure after the accept is saved makes Retry `openLesson {ideaId}`
- [ ] `openLesson {ideaId?}` writes a Lesson for an idea without one; refuses one that has a Lesson; Lessons numbered with `nextLessonNumber`, file names `NNNN-<slug>.html`
- [ ] Quiz shuffled once on save (`shuffleQuiz`, seed lesson number × 1000 + question index), indexes remapped
- [ ] `lessonMarkup` block mode: paragraphs, `- ` lists, `$$…$$`, escape-first, glossary tooltips never inside tags
- [ ] LearnScreen three-column grid; left Key ideas list with ○/📄/✓ and Grill Status icons (click selects or sends `openLesson` while active); selection from `?idea`, else newest Lesson, new Lesson selected automatically; "No lesson on “<title>” yet…" / "Pick a key idea to learn…"
- [ ] LessonView in-page (`<article class="lesson">`), source links open the source viewer, footer "Anything unclear? Ask Claude on the right."
- [ ] `fakeClaudeScript` writes a plausible Lesson passing the hard and soft checks
- [ ] API-seam tests (first Lesson, Retry redirect, `openLesson` refusal, prompt lines, glossary merge) and renderer tests for block mode
