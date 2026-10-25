# 11: Notes for Claude

**What to build:** Notes for Claude live in the LearnScreen's right column. They are corrections and instructions that Claude follows in every Lesson, Review lesson and answer written after them. A Note can be pinned to one Key idea, so it applies only where that idea is involved. "📌 Add as note" on an Ask Claude answer prefills a Note. Spec: `.scratch/learn-mode/spec.md` (slice 26 Notes part; Learn rules: Lesson prompt Notes lines, Side questions); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (notes lines), UI per 04-UI.md (NotesForClaude, SideQuestions "📌 Add as note").

**Blocked by:** 07 (Ask Claude in Learn)

**Status:** ready-for-agent

- [ ] Shared commands `addNote {text, ideaId?}`, `editNote {noteId, text, ideaId?}`, `deleteNote {noteId}`: ids `n1..`, text non-blank and ≤2000, `ideaId` must be a Key idea; no Claude call; keep the shown error
- [ ] Notes lines copied exactly ("Notes from the learner (follow them; where a note contradicts the page you cite, say so instead of quietly picking one):", "- (on i3) <text>" / "- <text>") in lesson, review lesson, rewrite and Learn side-question prompts; omitted when none apply
- [ ] Which Notes apply: unpinned plus pinned to the Lesson's idea; for a review, pinned to any idea of its group; for a side question, pinned to the open Lesson's idea(s) (`lessonNumber`)
- [ ] NotesForClaude UI: "Notes for Claude", "＋ Add", help text, "No notes yet.", note with scope "All lessons" / "Only: <idea title>", "✎", "🗑" (no confirm); editor textarea (4 rows, max 2000, guide placeholder), "Applies to" select (open Lesson's idea first), "Save", "Cancel"
- [ ] "📌 Add as note" on Learn answers prefills the editor with the simpler text, else the answer (works while busy)
- [ ] Notes are kept by Learn Start over and not copied by Copy
- [ ] API-seam tests for the commands and for which Notes reach each prompt; jsdom NotesForClaude test
