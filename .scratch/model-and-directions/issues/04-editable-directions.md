# 04: Directions can be edited at any Stage

**What to build:** The learner opens "✏ Directions" in the Session top bar at any Stage, changes the text and saves; there is no confirmation. From then on, everything Claude writes in either Mode follows the new Directions: the next Lesson, a Lesson written again, Review lessons, Rounds, Hints and Side questions. Each Mode's Claude conversation is told once that they changed. Nothing already written is rewritten. Spec: `.scratch/model-and-directions/spec.md` (Directions, Session top bar, New-Session form).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A `setDirections` shared command saves the trimmed text on the Session at any Stage, and waits behind a running Claude call as renaming does. Text over a new Directions length limit is refused with a rule error in the current Language. The new-Session form gets the same limit.
- [ ] Every prompt that carries the Directions carries the current ones. The first message of each Mode's Claude conversation after a change says once: "The learner changed their Directions; follow these from now on: …".
- [ ] The Briefing, Key ideas, Lessons, Quizzes, Rounds and history already written stay unchanged. The Grill Summary and the Copy prefill show the current Directions.
- [ ] Session top bar:
  - the "🔒 Directions" tooltip becomes "Directions: …", without the lock;
  - a "✏ Directions" link-button by "✏ Rename" opens an editor holding the current text, and saves on Save.
- [ ] The new-Session form's note reads "Name and documents lock once you start." Every new or changed string in both Languages.
- [ ] API tests:
  - saved and remembered after a restart;
  - waits behind a gated call;
  - the next Lesson's and Round's prompts carry the new Directions, plus the changed line once per Mode;
  - earlier Lessons and the Briefing are unchanged;
  - over-limit text is refused.

  Component tests for the top bar editor and the form note, in English and Chinese.
- [ ] Guides: 01 (Directions), 03 (the Directions-changed line), 04 (top bar, form note, exact English labels).
