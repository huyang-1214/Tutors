# 06: The app's own text in Chinese: Grill screens

**What to build:** With 中文 selected, Grill's own screens are in Chinese: the Round (QuestionCard, hints, give up, submit, Next round, Final round notices, Key ideas panel and pills, "📘 Learn this") and the Summary screen. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text).

**Blocked by:** 04 (strings module and Language context)

**Status:** ready-for-agent

- [ ] RoundScreen, QuestionCard, Feedback, the Key ideas panel / dropdown and its idea rows, SummaryScreen, and any other Grill-only component
- [ ] Use the shared Level / Verdict / Status names and location labels from ticket 04 (Grill-only components that show them)
- [ ] Strings live only in the Grill area of the strings module
- [ ] No user-facing English left inline in Grill-only components
- [ ] Component tests: representative Chinese labels on a Round with an open and a closed Question, and on the Summary; existing English tests unchanged

## Comments
