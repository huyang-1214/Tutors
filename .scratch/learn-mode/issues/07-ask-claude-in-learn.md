# 07: Ask Claude, Simplify, Compact and Clear in Learn

**What to build:** The LearnScreen's right column holds Ask Claude: the learner asks about the Documents and gets a full answer with its location ("⏳ Asking Claude…"). There is no open-question check, because the Quiz is practice. Any answer can be said again, simpler. "🧹 Clear" empties the list and "🗜 Compact" shrinks Learn's Claude conversation. Spec: `.scratch/learn-mode/spec.md` (slices 22 and 27 Learn parts; Deviations: `learnSideQuestion {question, lessonNumber?}`); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (sideQuestion, simplify), UI per 04-UI.md (SideQuestions, LearnScreen right column).

**Blocked by:** 03 (First Lesson, in the page)

**Status:** ready-for-agent

- [x] `learnSideQuestion {question, lessonNumber?}`: Learn prompt (no open-questions lines; Notes lines once 11 lands), reply `{answer, location?, isHint}` (+G), stored oldest first; refusals for blank and before Learn starts
- [x] `learnSimplify {target: {kind:"sideAnswer", sideQuestionIndex}}` stores `simpler` on that answer; stale index refused
- [x] `learnClearSideQuestions` (no Claude call) and `learnCompact` ("Compacting Claude's memory of this Learn…"; refused without a conversation; returned id stored)
- [x] `SideQuestions` becomes Mode-aware (command types, which conversation id enables Compact, Learn hides the hint label); right column panes: Ask Claude (50%, vertically resizable), Notes placeholder (≤35%, filled in 11), Glossary (editable)
- [x] The "Ask Claude" prompt and answers are in Learn's conversation only; Grill's Side questions are untouched
- [x] API-seam tests for all four commands (including `lessonNumber` carried in the context) and a jsdom test of the Learn variant

## Comments

- 2026-10-25: Done, with two parts left to ticket 11 (see "Left for ticket 11"). Notes for later tickets:
  - **Prompt** (`LearnTutor.answerSideQuestion`, step `sideQuestion`):
    - The lines are "Step: side question.", "The learner asks: …", "Answer from the documents in plain words, with the location you took it from, and set isHint to false.", then the glossary line.
    - My reading of guide §3.6: its "If answering would give away…" and "Otherwise answer…" lines go with Grill's open-questions block. Learn has no open Question, so it gets one plain instruction in their place. The reply is Grill's (`isHint` kept, always false here).
    - The step context is Grill's `{ question, openQuestions: [] }`, so fake Claude and scripts answer it as before.
  - **Commands**:
    - `learnSideQuestion {question, lessonNumber?}`: trims the question. It is refused before Learn starts, when blank ("Write a question first.") and for an unknown `lessonNumber` ("There is no lesson N."). Busy "Asking Claude…". It merges glossary terms and stores the answer oldest first.
    - `learnCompact`: busy "Compacting Claude's memory of this Learn…"; refused with "Learn has no Claude conversation to compact yet."
    - `learnClearSideQuestions`: refused before Learn starts. It keeps the conversation id, and a later simplify on a cleared index is refused ("There is no such Side question.").
  - **Web — `SideQuestions`** takes:
    - `mode` and `sdkSessionId` (Compact needs one);
    - `lessonNumber`, the Lesson open, sent with Learn's questions;
    - `actions(sideQuestionIndex, asked)`, which renders extra buttons under each answer. **Tickets 11 ("📌 Add as note") and 13 ("📘 Add to this lesson") plug into `actions`.**
    The commands per Mode are in `commandsOf`. The hint label shows only when `isHint` is true, so never in Learn. The RoundScreen passes `mode="grill"` and Grill's conversation id.
  - **Web — Learn's right column**: `.learn-side` is a flex column holding `.learn-ask` (50% high, at least 160px, `resize: vertical`) and `.learn-glossary`.
  - **Left for ticket 11**:
    - **No Notes pane yet**: it arrives with ticket 11, between Ask Claude and the glossary (≤35% high).
    - **`lessonNumber` isn't in the side-question step context yet**: the command checks it and passes nothing to Claude. Ticket 11 uses it to choose the pinned Notes, and can add it to the context then.
  - **Tests**:
    - `server/api/learnSideQuestions.test.ts` (11).
    - Two Learn cases in `SideQuestions.test.tsx`: Learn's command types with `lessonNumber`, and `actions` ordering.
    - A Learn case in `busyRule.test.tsx`. While busy, only navigation, the written-Lesson buttons, "🔥 Grill me on this", source links and the model select stay usable. A Grill error doesn't show on the Learn page.
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders): the right column lays out Ask Claude above the glossary. Asking with Enter showed the answer with its location link and "Say that again, simpler".
