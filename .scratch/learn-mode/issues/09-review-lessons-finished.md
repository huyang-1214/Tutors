# 09: Review lessons and Learn Finished

**What to build:** Once every idea's Lesson is done, "Review lesson →" writes Review lessons ("Writing your review lesson…"). Each one connects a group of up to six ideas. Every section connects 2–3 of them, every idea of the group is covered, and every quiz question involves at least two ideas. When every Lesson and every Review lesson is done, Learn is Finished and the "🎉 Learn finished" card appears. Spec: `.scratch/learn-mode/spec.md` (slice 24; Learn rules: Review lessons, Finished; Deviations: Finished is stricter, single-idea Sessions); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (reviewLesson, review check), UI per 04-UI.md (LearnScreen).

**Blocked by:** 05 (Quiz), 06 (Next lesson and links between Modes)

**Status:** ready-for-agent

- [x] `planReviewLessons`: as few groups of ≤6 as possible, in Briefing order, as even as possible, larger first (7 → 4+3, 13 → 5+4+4); one Key idea → no Review lessons
- [x] `isReviewUnlocked` (every idea Lesson done now) and `nextReviewGroup`; `openReviewLesson` refused while locked or when every group has a Review lesson
- [x] Review lesson prompt copied exactly ("Step: review lesson k of n.", connection lines, referenceEntries line, Notes once 11 lands, glossary); reply with sections 1–8 each with `ideaIds`, quiz items with `ideaIds`; hard review check and quiz check, soft word-count check
- [x] Review lessons already written stay open and answerable if an idea Lesson becomes un-done
- [x] Finished when every idea Lesson and every planned Review lesson is done; Regenerate/Add (12, 13) and quizzes lock once finished
- [x] LearnScreen: review list "🧩/✓ Review lesson k", "Review lesson →" (no next idea, active), "Every key idea's lesson is done.", "Connects: …" on review sections; finished card with lesson list ("page" links), sheets and "🔥 Grill me"; "How it all fits together" sheet now fills
- [x] `fakeClaudeScript` writes Review lessons passing the review check
- [x] Rules tests for grouping (1–15 ideas) and Finished (including an un-done Lesson blocking it); API-seam test of a full Learn from Briefing to Finished

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Shared helpers**:
    - `planReviewLessons`, `isReviewUnlocked`, `reviewLessonsOf`, `nextReviewGroup` and `isLearnFinished` now live in `shared/lessonProgress.ts`, because the web needs them for "Review lesson →". The server rules import them.
    - `nextReviewGroup(learn, ideas)` returns `{ ideaIds, number, of }` for the first planned group without a Review lesson. A group is matched by its exact idea ids in order.
  - **Rules**: `reviewGroupToWrite(learn, ideas)` refuses with "Finish every key idea's lesson first." or "Every review lesson is written." (my wording).
  - **Step** `reviewLesson`:
    - Typed context `{ lessonNumber, reviewNumber, reviewCount, ideas: [{id, title}] (≥2) }`. The prompt is the guide's lines; **tickets 11 and 12** add the Notes and Regenerate lines before the glossary line.
    - `reviewLessonReplySchema` extends the lesson reply: sections 1–8, each with `ideaIds`; quiz items with `ideaIds`.
    - Hard checks are `reviewProblem`, then `quizProblem`; the soft check is `choiceWordsProblem`. Review-check messages, my wording:
      - "X isn't one of this review's ideas (…).";
      - "section k connects n idea(s): each section connects 2 to 3 of them.";
      - "no section covers …: cover every idea at least once.";
      - "quiz question k involves one idea: every quiz question involves at least two.".
  - **Command** `openReviewLesson`: busy "Writing your review lesson…". It is refused before Learn starts and at the Briefing. It saves the Lesson as `kind: "review"` with the group's idea ids and the Quiz shuffled.
  - **Saved pages and LessonView**: review sections show "Connects: <idea titles>" (`.connects` / `.lesson-connects`).
  - **LearnScreen** selection is now `{ ideaId } | { lessonNumber } | null`, so Review lessons can be selected; a new Lesson of either kind is selected when written. The left column, top to bottom:
    1. the Key ideas list;
    2. "Next lesson →";
    3. the review list ("🧩"/"✓ Review lesson k");
    4. "Review lesson →", while active, unlocked and a group is left;
    5. "Every key idea's lesson is done." once unlocked;
    6. the sheet links.
  - **Finished card**: the centre shows it above the selected Lesson once Learn has finished. It lists every Lesson with its "page" link, both sheets by title, and "🔥 Grill me".
  - **Fake Claude**'s `reviewLesson` pairs neighbouring ideas (the last with the first), so every idea is covered and each section connects two. Both quiz questions name the first two ideas.
  - **Not done here**: "Review lessons already written stay open and answerable if an idea Lesson becomes un-done" holds by construction: a written Review lesson is never removed, and the Quiz locks only once Learn finishes. Nothing un-does a Lesson until tickets 12 and 13, so the API test for it comes with them.
  - **Tests**: `server/api/reviewLessons.test.ts` (4: the full run to Finished with the exact prompt, 7 ideas → 4 + 3, refused until unlocked, the review check's retry) and the review helpers in `shared/lessonProgress.test.ts`.
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders):
    - The Session was driven to its Review lesson through the API, then its Quiz answered in the browser.
    - Learn finished: the card lists all six Lessons with page links, both sheets and "🔥 Grill me". Review sections show "Connects: …", and Redo is locked once finished.
