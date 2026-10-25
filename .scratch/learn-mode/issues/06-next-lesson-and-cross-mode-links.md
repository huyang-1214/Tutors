# 06: Next lesson, open any idea, and links between Modes

**What to build:** "Next lesson →" picks the next idea from Grill's Statuses (missed → partial → unseen → understood, then Briefing order). Any idea's Lesson can be opened from the list. Grill's "📘 Learn this" on a missed Question opens that idea's Lesson in Learn, and Grill's Key ideas panel shows "📘 lesson done". Each Lesson ends with "🔥 Grill me on this". Spec: `.scratch/learn-mode/spec.md` (slice 21; Learn rules: Next pick; Scope: entry points); UI per guidance/04-UI.md (LearnScreen, LessonView footer, QuestionCard, RoundScreen right column).

**Blocked by:** 05 (Quiz)

**Status:** ready-for-agent

- [x] `pickNextIdea` in `shared/lessonProgress.ts`: ideas without a done Lesson, by Grill Status order then Briefing order (Briefing order alone without Grill)
- [x] "Next lesson →" (while active) selects the picked idea's Lesson if it exists, else sends `openLesson {ideaId}`; selecting ideas that have Lessons works while busy
- [x] `?idea=<id>` with no Lesson sends `openLesson` once when active and idle; at Learn's Briefing it becomes the first idea for "Start learning →"
- [x] "📘 Learn this" (": <title>" when several ideas) on missed closed Questions, per idea not judged correct (all ideas if correct-but-hinted), reusing `wasQuestionMissed`; goes to `/sessions/<id>/learn?idea=<ideaId>`
- [x] Grill's Key ideas panel shows "📘 lesson done" for ideas whose Learn Lesson is done
- [x] LessonView footer "🔥 Grill me on this" opens the Grill page (which starts Grill with no call if needed)
- [x] Rules tests for the pick order; API-seam test from a Grill Session to a Lesson via `?idea`; jsdom test for "📘 Learn this"

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **"Next lesson →"** sits under the Key ideas list while Learn is active and `pickNextIdea` finds an idea. It runs the list's own `open`: it selects the idea, and sends `openLesson` when the idea has no Lesson. That idea's Lesson may be written but not done; then it is only selected, which is what "without a done Lesson" asks.
  - **When there is no next idea, the button is hidden**: every idea Lesson is done. **Ticket 09 shows "Review lesson →" in its place.**
  - **`?idea`** with no Lesson sends `openLesson` once, from a `useEffect` guarded by a ref, when Learn is active and Claude is idle. At Learn's Briefing the route's `ideaId` already flows to "Start learning →" (ticket 02).
  - **"📘 Learn this"** is `LearnThis` in `QuestionCard.tsx`. It renders under the Feedback of a closed Question that `wasQuestionMissed`: one button per Verdict whose `countedVerdict` isn't correct, so a correct Answer after a Hint offers every idea. The title is added only when the Question tests several ideas, with no glossary tooltip inside the button. These buttons only navigate, so they stay usable while busy; `busyRule.test.tsx` now lists them among the enabled buttons.
  - **Grill's Key ideas panel** shows `<span class="lesson-done-tag">📘 lesson done</span>` (`lessonDone(view.learn, ideaId)` in `RoundScreen.tsx`).
  - **LessonView footer**: "Anything unclear? Ask Claude on the right. · Open as a page · 🔥 Grill me on this". The last opens the Session's Grill page, whose auto-start opens Grill at the shared Briefing with no call.
  - **API side**: `learnAcceptBriefing {ideaId}` and `openLesson {ideaId}` were already tested in `lesson.test.ts` (tickets 02–03), so no new API test was needed.
  - **New tests**: `shared/lessonProgress.test.ts` (the learning order and `pickNextIdea`), and four "📘 Learn this" cases in `QuestionCard.test.tsx`.
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders):
    1. A wrong Answer on Q4 offers "📘 Learn this", which opened `/learn?idea=i4` and wrote idea 4's Lesson at once.
    2. The list shows idea 4 missed (❌), and "Next lesson →" is offered.
    3. "🔥 Grill me on this" returned to the Round, where the panel shows "📘 lesson done" on the one idea whose Lesson is done.

