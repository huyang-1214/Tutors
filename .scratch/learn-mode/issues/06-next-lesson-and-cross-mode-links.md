# 06: Next lesson, open any idea, and links between Modes

**What to build:** "Next lesson →" picks the next idea from Grill's Statuses (missed → partial → unseen → understood, then Briefing order). Any idea's Lesson can be opened from the list. Grill's "📘 Learn this" on a missed Question opens that idea's Lesson in Learn, and Grill's Key ideas panel shows "📘 lesson done". Each Lesson ends with "🔥 Grill me on this". Spec: `.scratch/learn-mode/spec.md` (slice 21; Learn rules: Next pick; Scope: entry points); UI per guidance/04-UI.md (LearnScreen, LessonView footer, QuestionCard, RoundScreen right column).

**Blocked by:** 05 (Quiz)

**Status:** ready-for-agent

- [ ] `pickNextIdea` in `shared/lessonProgress.ts`: ideas without a done Lesson, by Grill Status order then Briefing order (Briefing order alone without Grill)
- [ ] "Next lesson →" (while active) selects the picked idea's Lesson if it exists, else sends `openLesson {ideaId}`; selecting ideas that have Lessons works while busy
- [ ] `?idea=<id>` with no Lesson sends `openLesson` once when active and idle; at Learn's Briefing it becomes the first idea for "Start learning →"
- [ ] "📘 Learn this" (": <title>" when several ideas) on missed closed Questions, per idea not judged correct (all ideas if correct-but-hinted), reusing `wasQuestionMissed`; goes to `/sessions/<id>/learn?idea=<ideaId>`
- [ ] Grill's Key ideas panel shows "📘 lesson done" for ideas whose Learn Lesson is done
- [ ] LessonView footer "🔥 Grill me on this" opens the Grill page (which starts Grill with no call if needed)
- [ ] Rules tests for the pick order; API-seam test from a Grill Session to a Lesson via `?idea`; jsdom test for "📘 Learn this"
