# 05: Quiz

**What to build:** Each Quiz question is checked the moment the learner presses "Check", with no Claude call: the inputs lock, correct choices go green, a wrong pick goes red, and "✓ Right" or "✗ Not quite" appears with the explanation. "Redo" clears the question, and the next Check replaces the saved answer. A Lesson is done once every question has an answer. Spec: `.scratch/learn-mode/spec.md` (slice 20; Learn rules: Quiz, Finished); UI per guidance/04-UI.md (Quiz).

**Blocked by:** 03 (First Lesson, in the page)

**Status:** ready-for-agent

- [ ] `answerQuiz {lessonNumber, questionIndex, chosenIndexes}`: no Claude call; validates indexes (single: exactly one; multiple: at least one); replaces the saved answer; refused while Learn isn't active
- [ ] `isQuizAnswerCorrect` and `isLessonDone` in `shared/lessonProgress.ts`, used by server and web
- [ ] Finished check runs after every event, but only becomes reachable once Review lessons exist (09) or the Session has one Key idea (then Learn finishes on that Lesson's last answer)
- [ ] Quiz UI: "Quiz", "**n.** text" (+ " (select all that apply)"), radios or checkboxes, Check, lock, colours, "✓ Right" / "✗ Not quite" + explanation, Redo; locked while busy or Learn not active; keyed by lesson number; "✓ Lesson done. Your answers are kept as practice; Grill statuses don't change."
- [ ] The left list's ✓ and "Key ideas d/n done" follow done-ness
- [ ] Rules tests (shuffle stability and remapping, done-ness, single-idea Finished), API-seam tests (no Claude request on Check, Redo replaces, refusals), jsdom Quiz test
