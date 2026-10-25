# 07: Ask Claude, Simplify, Compact and Clear in Learn

**What to build:** The LearnScreen's right column holds Ask Claude: the learner asks about the Documents and gets a full answer with its location ("⏳ Asking Claude…"). There is no open-question check, because the Quiz is practice. Any answer can be said again, simpler. "🧹 Clear" empties the list and "🗜 Compact" shrinks Learn's Claude conversation. Spec: `.scratch/learn-mode/spec.md` (slices 22 and 27 Learn parts; Deviations: `learnSideQuestion {question, lessonNumber?}`); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (sideQuestion, simplify), UI per 04-UI.md (SideQuestions, LearnScreen right column).

**Blocked by:** 03 (First Lesson, in the page)

**Status:** ready-for-agent

- [ ] `learnSideQuestion {question, lessonNumber?}`: Learn prompt (no open-questions lines; Notes lines once 11 lands), reply `{answer, location?, isHint}` (+G), stored oldest first; refusals for blank and before Learn starts
- [ ] `learnSimplify {target: {kind:"sideAnswer", sideQuestionIndex}}` stores `simpler` on that answer; stale index refused
- [ ] `learnClearSideQuestions` (no Claude call) and `learnCompact` ("Compacting Claude's memory of this Learn…"; refused without a conversation; returned id stored)
- [ ] `SideQuestions` becomes Mode-aware (command types, which conversation id enables Compact, Learn hides the hint label); right column panes: Ask Claude (50%, vertically resizable), Notes placeholder (≤35%, filled in 11), Glossary (editable)
- [ ] The "Ask Claude" prompt and answers are in Learn's conversation only; Grill's Side questions are untouched
- [ ] API-seam tests for all four commands (including `lessonNumber` carried in the context) and a jsdom test of the Learn variant
