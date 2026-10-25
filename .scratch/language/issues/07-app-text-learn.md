# 07: The app's own text in Chinese: Learn screens

**What to build:** With 中文 selected, Learn's own screens are in Chinese: the LearnScreen (Key ideas list, Next lesson, Review lessons, reference sheet links, the finished card), LessonView (Connects, Builds on, Example, Recap, the added pill, footer links, Regenerate confirm), the Quiz, and Notes for Claude. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text).

**Blocked by:** 04 (strings module and Language context)

**Status:** ready-for-agent

- [x] LearnPage, LearnScreen, LessonView, Quiz, NotesForClaude, and Learn-only parts of shared components (e.g. "📘 Add to this lesson", "📌 Add as note" if they are Learn-only)
- [x] Strings live only in the Learn area of the strings module
- [x] No user-facing English left inline in Learn-only components
- [x] Component tests: representative Chinese labels on the LearnScreen with a Lesson open, the Quiz (checked right and wrong) and Notes for Claude; existing English tests unchanged

## Comments

- 2026-10-25: Built.
  - **Strings**: all in `codes/shared/strings/learn.ts`. Top-level keys are the LearnPage (loading, "couldn't read the documents", Retry, the reading wait) and the LearnScreen (Key ideas list, Next lesson, Review lessons, reference sheet links, the empty states, the finished card, the Glossary heading). Three nested groups: `lesson` (LessonView, Regenerate confirm included), `quiz` and `notes`. Components read `useStrings().learn` (or `.learn.lesson` / `.quiz` / `.notes`).
  - **"📘 Add to this lesson" and "📌 Add as note"** are not in `SideQuestions`. They are the `actions` render prop that `LearnScreen.tsx` passes to it, so they are translated here, in `learn.ts` (`addToLesson`, `addToLessonTitle`, `addAsNote`). Ticket 05 doesn't need to do them: it would have had to edit `LearnScreen.tsx`.
  - **Shared labels used**: `labels.referenceSheetTitles` for the finished card's sheet links (it used to read `referenceSheets[].title`) and for the left bar's "🧩 How it all fits together". The left bar's idea-sheet link stays its own short label, "📄 Reference sheet" / "📄 参考表", as before. `referenceSheets[].title` is kept, as 04 asked.
  - **Prefix labels** that sit right before a list or a title ("Builds on: ", "Connects: ", "Only: ") carry their own trailing space in English and none in Chinese (`基于：`, `关联：`, `仅限：`), so the JSX adds no space. The wait hints work the same way: `" (usually 30–70 seconds)"` vs `（通常需要 30–70 秒）`. "No lesson on “…” yet" is split around the idea's title (`noLessonOnBefore` / `noLessonOnAfter`) because the title is a `MathText`.
  - **Chinese wording, where the spec was silent**: Lesson 课 (Review lesson 复习课, Next lesson 下一课 →), Key idea 关键概念 (as in 04's 关键概念一览), Quiz 测验, Check 核对, Redo 重做, ✓ Right / ✗ Not quite → ✓ 正确 / ✗ 不太对 (as the Verdict names), Example 例子, Recap 小结, Notes for Claude 给 Claude 的备注, Glossary 术语表, reference sheet 参考表, "(select all that apply)" → （多选，选出所有正确项）, the added pill ✚ 根据你的提问补充, Learn finished 🎉 学习完成, Grill me 🔥 考问我.
  - **Not translated**: the busy message itself (`view.busy.message`, server-written, ticket 08) and the server's error text inside "Claude couldn't read the documents: …". The top bar, Ask Claude, the error banner, the source links and the glossary list on the Learn screen are 05's components, so they stay English until 05 merges.
  - **For ticket 08**: the saved Lesson pages' fixed headings should match the app, so please use the same Chinese words: 基于： / 关联： / ✚ 根据你的提问补充 / 例子 / 小结 / 测验 / （多选，选出所有正确项）. A cleanup after the merges could have `lessonDocuments.ts` read `learnStrings` directly.
  - **Tests**:
    - `web/src/screens/LearnScreen.test.tsx` (new, 2): with 中文 and a Lesson open, the Key ideas heading and state label, Next lesson, Builds on, the added pill, Example, Recap, Quiz, the footer links, Notes for Claude, Glossary, and the Regenerate confirm; the finished card with the reference sheet's Chinese title.
    - `web/src/components/Quiz.test.tsx` (+2): a right and a wrong answer checked, select-all, Redo and the done line in Chinese; Check in Chinese.
    - `web/src/components/NotesForClaude.test.tsx` (+2): heading, Add, each note's "applies to", the edit/delete tooltips, the editor's label, choices and buttons; the empty state.
    - The existing English tests (busy rule included) run unchanged.
  - **Not checked in the running app**: the brief says not to start the server.
