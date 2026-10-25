# 05: Quiz

**What to build:** Each Quiz question is checked the moment the learner presses "Check", with no Claude call: the inputs lock, correct choices go green, a wrong pick goes red, and "✓ Right" or "✗ Not quite" appears with the explanation. "Redo" clears the question, and the next Check replaces the saved answer. A Lesson is done once every question has an answer. Spec: `.scratch/learn-mode/spec.md` (slice 20; Learn rules: Quiz, Finished); UI per guidance/04-UI.md (Quiz).

**Blocked by:** 03 (First Lesson, in the page)

**Status:** ready-for-agent

- [x] `answerQuiz {lessonNumber, questionIndex, chosenIndexes}`: no Claude call; validates indexes (single: exactly one; multiple: at least one); replaces the saved answer; refused while Learn isn't active
- [x] `isQuizAnswerCorrect` and `isLessonDone` in `shared/lessonProgress.ts`, used by server and web
- [x] Finished check runs after every event, but only becomes reachable once Review lessons exist (09) or the Session has one Key idea (then Learn finishes on that Lesson's last answer)
- [x] Quiz UI: "Quiz", "**n.** text" (+ " (select all that apply)"), radios or checkboxes, Check, lock, colours, "✓ Right" / "✗ Not quite" + explanation, Redo; locked while busy or Learn not active; keyed by lesson number; "✓ Lesson done. Your answers are kept as practice; Grill statuses don't change."
- [x] The left list's ✓ and "Key ideas d/n done" follow done-ness
- [x] Rules tests (shuffle stability and remapping, done-ness, single-idea Finished), API-seam tests (no Claude request on Check, Redo replaces, refusals), jsdom Quiz test

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Rules**:
    - `applyLearnEvent(learn, ideas, event)` now takes the Session's Key ideas, which decide Finished.
    - New event `quizAnswered`. It stores `chosenIndexes` sorted and de-duplicated, then sets the stage to finished when `isLearnFinished` holds. It is refused, in my wording:
      - "There is no lesson N.";
      - "Lesson N has no quiz question K.";
      - "That choice isn't one of the question's.";
      - "Pick at least one choice.";
      - "Pick one choice." (single);
      - "The quizzes can be answered only while Learn is going." (any stage but active).
    - `planReviewLessons(ideas)` is in already, because Finished needs it. It splits the ideas, in Briefing order, into as few groups of at most 6 as hold them, as even as possible, larger first; it returns `[]` for a single idea. **Ticket 09 uses it as it is** and adds `nextReviewGroup`.
    - `isLearnFinished(learn, ideas)` needs every idea Lesson done, as many Review lessons as planned, and all of them done.
  - **Command** `answerQuiz` (Learn command, no Claude call, no busy state): its only refusal outside the rules is "Learn hasn't started yet.". Being a Mode command, it clears a shown error, as Grill's commands do. The store re-renders the saved pages on each answer; they show no answers, so nothing visible changes.
  - **Home**: `lessonsDoneCount` now counts idea Lessons done.
  - **Web**:
    - `components/Quiz.tsx` (`lesson`, `glossary`, `locked`, `send`) is rendered by LessonView, keyed by lesson number. LessonView now takes `quizLocked` and `send`; LearnScreen passes `busy || !active`.
    - Each question keeps its picks locally. Check sends `answerQuiz`, and the saved answer then shows locked:
      - correct choices `.quiz-choice.correct` (green), the chosen wrong one `.wrong` (red);
      - "✓ Right" / "✗ Not quite", the explanation (block MathText), and Redo.
    - Redo clears the picks and shows the question open again until the next Check is saved.
    - Numbering comes from the `<ol>`, not a bold "**n.**" in the text.
  - **Fake Claude**'s quiz explanations name the right choices instead of their position, since the app shuffles them.
  - **Tests**: rules (quiz answers, `planReviewLessons` for 1–15 ideas, `isLearnFinished` including a Lesson written again), `server/api/quiz.test.ts` (7, including Grill unchanged and the single-idea Finished), `web/src/components/Quiz.test.tsx` (6).
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders): one wrong single answer and one right multiple answer. The colours, feedback and Redo show; the left list's ✓ and "1/5 done" update.

