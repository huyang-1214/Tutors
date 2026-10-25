# 03: First Lesson, in the page

**What to build:** "Start learning →" writes the first Lesson ("⏳ Writing your lesson… (usually 30–70 seconds)") and the LearnScreen shows it in-page: "Builds on:", title, why it matters, sections with source links, example and recap, rendered through the safe renderer's new block mode. The Quiz is shown (read-only until 05). Spec: `.scratch/learn-mode/spec.md` (slice 19 in-page part; Learn rules: Accept, Lesson prompt; Safe renderer); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (lesson), UI per 04-UI.md (LearnScreen, LessonView).

**Blocked by:** 02 (Start with Learn and the shared Briefing)

**Status:** ready-for-agent

- [x] Lesson reply schema per guide §3.6 (sections 1–6, recap 2–5, quiz 2–4 of choices 3–5, +G); hard quiz check and soft word-count check; glossary merged
- [x] Lesson prompt copied exactly: directions, all idea lines, "Lessons done so far" (Lessons written), Grill statuses (or "Grill hasn't questioned the learner yet."), the idea and its source locations, glossary line
- [x] `learnAcceptBriefing` writes the first Lesson for `ideaId` or the first pick; a Lesson failure after the accept is saved makes Retry `openLesson {ideaId}`
- [x] `openLesson {ideaId?}` writes a Lesson for an idea without one; refuses one that has a Lesson; Lessons numbered with `nextLessonNumber`, file names `NNNN-<slug>.html`
- [x] Quiz shuffled once on save (`shuffleQuiz`, seed lesson number × 1000 + question index), indexes remapped
- [x] `lessonMarkup` block mode: paragraphs, `- ` lists, `$$…$$`, escape-first, glossary tooltips never inside tags
- [x] LearnScreen three-column grid; left Key ideas list with ○/📄/✓ and Grill Status icons (click selects or sends `openLesson` while active); selection from `?idea`, else newest Lesson, new Lesson selected automatically; "No lesson on “<title>” yet…" / "Pick a key idea to learn…"
- [x] LessonView in-page (`<article class="lesson">`), source links open the source viewer, footer "Anything unclear? Ask Claude on the right."
- [x] `fakeClaudeScript` writes a plausible Lesson passing the hard and soft checks
- [x] API-seam tests (first Lesson, Retry redirect, `openLesson` refusal, prompt lines, glossary merge) and renderer tests for block mode

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Data** (`shared/schemas.ts`):
    - `quizQuestionSchema`, `lessonContentSchema` (sections 1–8, so Review lessons fit) and `lessonSchema` (`fileName` must match `^\d{4}-[a-z0-9-]+\.html$`).
    - `learnProgressSchema.lessons` has an empty default, so ticket 02's files still parse.
    - The reply schema is stricter (`lessonReplySchema`, flat as the spike sent it: content fields plus `quiz` and `newGlossaryTerms`, sections 1–6, recap 2–5).
  - **Shared helpers** (`shared/lessonProgress.ts`), for server and web:
    - `isQuizAnswerCorrect` and `isLessonDone` (every question has `chosenIndexes`).
    - `ideaLessonOf(learn, ideaId)`.
    - `ideasInLearningOrder(ideas, grill)` (by Grill Status missed → partial → unseen → understood, then Briefing order) and `pickNextIdea` (the first without a done Lesson). Ticket 06's "Next lesson →" can use them as they are.
  - **Rules** (`server/learn/rules.ts`):
    - `applyLearnEvent` handles `briefingAccepted` and `lessonWritten`; later tickets add events there.
    - `ideaToTeach(learn, ideas, grill, ideaId?)` refuses with "There is already a lesson on iN.", "There is no key idea iN." or "Every key idea has a lesson.", all my wording.
    - `newLesson`, `nextLessonNumber` and `lessonFileName`. The file name takes the title's words in lowercase, dashed, with accents dropped, cut at a word's end to at most 60 characters, else "lesson".
    - `shuffleQuiz(quiz, lessonNumber)` uses mulberry32, seeded with the lesson number × 1000 + the question index. It moves `correctIndexes` and any `chosenIndexes` with their choices. **Tickets 12 and 13 should call it again on their new quiz**: `newLesson` does it for new Lessons.
  - **Step** `lesson`:
    - Its typed context is `{ lessonNumber, idea: {id, title, sources}, lessonsDone: [{ideaId, title}] }`.
    - The prompt is the guide's lines. "Lessons done so far" lists idea Lessons *written* (spec Q29), each as `iN (<the Lesson's title>)`.
    - "Grill statuses: … " lists every idea once Grill has a Round. It reads "Grill statuses: Grill hasn't questioned the learner yet." when Grill is null or has no Round.
    - Checks: the hard quiz check returns my messages ("quiz question 1 is single, so it needs exactly one correct choice (got 2)." and the like). The soft check uses the guide's own word-count message.
    - `LearnTutor.writeLesson` returns the quiz in Claude's order; the command shuffles it on save.
  - **Commands**:
    - `learnAcceptBriefing` saves Learn active first, then writes the first Lesson ("Writing your lesson…"). A failure becomes `RetryWithCommandError({type:"openLesson", ideaId})`. Before any call it dry-runs `ideaToTeach` (Grill not read at that point, so only `ideaId` is checked). After the lookup it picks for real, with Grill.
    - `openLesson {ideaId?}` is refused before Learn starts and at the Briefing ("Start learning from the Briefing first."). It isn't yet refused once Learn has finished: no idea is left without a Lesson then, so `ideaToTeach` refuses anyway.
  - **Renderer**: `renderMarkup(text, glossary, { block: true })` adds:
    - paragraphs split by blank lines, with line breaks read as spaces;
    - runs of `- ` lines as `<ul>`, mixed with paragraph lines in one chunk;
    - `$$…$$` display maths, spanning lines, wrapped in its `<p>`.
    Glossary tooltips mark the first use across the whole block text. `MathText` takes `isBlock`, which renders a `<div>`. **The MathML output for saved pages (ticket 04) is not in yet.**
  - **Web**:
    - **`LearnScreen`** (`learn` and `ideaId` props) has three columns, `.learn-screen` 260px / 1fr / 300px:
      - Left: the Key ideas with ○/📄/✓, the guide's tooltips and Grill's Status icons. An idea without a Lesson can't be pressed while busy; one with a Lesson always can.
      - Centre: "⏳ Writing your lesson… (usually 30–70 seconds)" while `learnAcceptBriefing` or `openLesson` runs (`writingCommands`; later tickets add theirs). Otherwise the LessonView or the guide's two empty texts.
      - Right: only the editable glossary for now (Ask Claude in 07, Notes in 11).
      - Selection is by idea id: from `?idea`, else the newest idea Lesson. A newly written Lesson is selected. **Ticket 09 needs to select Review lessons too.** `?idea` with no Lesson doesn't send `openLesson` yet (ticket 06).
    - **`LessonView`** shows:
      - "Builds on:" buttons that open those ideas' Lessons, only for ideas with a Lesson;
      - the title, why it matters, sections with `SourceLink`s in a `div.lesson-sources` (a `SourceLink` can't sit in a `<p>`), the example and the recap;
      - the Quiz **as a read-only list** (ticket 05 makes it work);
      - the footer "Anything unclear? Ask Claude on the right." (Ask Claude arrives in 07).
      The top bar's subtitle is the open Lesson's title.
  - **Fake Claude**: the `lesson` step returns a Lesson with a list, display maths, and two quiz questions of equal word counts. Its `buildsOnIdeaIds` is the last Lesson done.
  - **Live test**: `sdkRunner.live.test.ts` now runs the `lesson` step with `lessonReplySchema`. **I didn't rerun it after the switch** (it costs a real call); the prompt and options are the same as the run that passed in ticket 01.
  - **Tests**: API-seam, rules and renderer tests cover the behaviour: `server/api/lesson.test.ts` (15), `server/learn/rules.test.ts` (20), and the block cases in `shared/lessonMarkup.test.ts`.
  - **Checked by running the app** once port 4317 was free (`--dev --fake-claude`, scratch folders):
    - Opening an idea writes and selects its Lesson. The three columns lay out as the guide has them; the list, bold, display maths, source links and recap render.
    - The second Lesson shows "Builds on:". Each Lesson's Quiz has its own shuffled order. A section's source link opens the viewer.
    - Fixed after looking: the idea buttons in the left list and the "Builds on" buttons rendered titles with glossary tooltips inside the button. That polluted the button's accessible name and nested a focusable `<abbr>` in a `<button>`. Titles inside buttons now render without the glossary, so later tickets should do the same for any button holding Claude text.
