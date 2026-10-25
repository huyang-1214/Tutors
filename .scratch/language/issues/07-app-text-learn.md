# 07: The app's own text in Chinese: Learn screens

**What to build:** With 中文 selected, Learn's own screens are in Chinese: the LearnScreen (Key ideas list, Next lesson, Review lessons, reference sheet links, the finished card), LessonView (Connects, Builds on, Example, Recap, the added pill, footer links, Regenerate confirm), the Quiz, and Notes for Claude. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text).

**Blocked by:** 04 (strings module and Language context)

**Status:** ready-for-agent

- [ ] LearnPage, LearnScreen, LessonView, Quiz, NotesForClaude, and Learn-only parts of shared components (e.g. "📘 Add to this lesson", "📌 Add as note" if they are Learn-only)
- [ ] Strings live only in the Learn area of the strings module
- [ ] No user-facing English left inline in Learn-only components
- [ ] Component tests: representative Chinese labels on the LearnScreen with a Lesson open, the Quiz (checked right and wrong) and Notes for Claude; existing English tests unchanged

## Comments
