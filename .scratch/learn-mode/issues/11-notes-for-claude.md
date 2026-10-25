# 11: Notes for Claude

**What to build:** Notes for Claude live in the LearnScreen's right column. They are corrections and instructions that Claude follows in every Lesson, Review lesson and answer written after them. A Note can be pinned to one Key idea, so it applies only where that idea is involved. "📌 Add as note" on an Ask Claude answer prefills a Note. Spec: `.scratch/learn-mode/spec.md` (slice 26 Notes part; Learn rules: Lesson prompt Notes lines, Side questions); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (notes lines), UI per 04-UI.md (NotesForClaude, SideQuestions "📌 Add as note").

**Blocked by:** 07 (Ask Claude in Learn)

**Status:** ready-for-agent

- [x] Shared commands `addNote {text, ideaId?}`, `editNote {noteId, text, ideaId?}`, `deleteNote {noteId}`: ids `n1..`, text non-blank and ≤2000, `ideaId` must be a Key idea; no Claude call; keep the shown error
- [x] Notes lines copied exactly ("Notes from the learner (follow them; where a note contradicts the page you cite, say so instead of quietly picking one):", "- (on i3) <text>" / "- <text>") in lesson, review lesson, rewrite and Learn side-question prompts; omitted when none apply
- [x] Which Notes apply: unpinned plus pinned to the Lesson's idea; for a review, pinned to any idea of its group; for a side question, pinned to the open Lesson's idea(s) (`lessonNumber`)
- [x] NotesForClaude UI: "Notes for Claude", "＋ Add", help text, "No notes yet.", note with scope "All lessons" / "Only: <idea title>", "✎", "🗑" (no confirm); editor textarea (4 rows, max 2000, guide placeholder), "Applies to" select (open Lesson's idea first), "Save", "Cancel"
- [x] "📌 Add as note" on Learn answers prefills the editor with the simpler text, else the answer (works while busy)
- [x] Notes are kept by Learn Start over and not copied by Copy
- [x] API-seam tests for the commands and for which Notes reach each prompt; jsdom NotesForClaude test

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Schema**: `noteSchema`, `Note` and `maxNoteLength` (2000) are now exported from `shared/schemas.ts`. The Session's `notes` uses them. The record format is unchanged.
  - **Shared commands** (no Claude call, no busy state; they keep a shown error, like the glossary edits):
    - `addNote` numbers notes after the highest id so far: n1, n2…, and a deleted id isn't reused while a higher one exists.
    - `editNote` keeps the id and `createdAt`; sending no `ideaId` unpins the note.
    - `deleteNote`.
    - The text is trimmed. Refusals, my wording: "Write the note first.", "Keep the note to 2000 characters or fewer.", "There is no key idea iN.", "There is no note nN."
  - **Prompts**:
    - `notesLines(session, ideaIds)` in `server/claude/promptLines.ts` gives the guide's heading line and `- (on iN) text` / `- text`. Each note's text is collapsed to one line, and nothing at all is added when no note applies.
    - It sits just before the glossary line in:
      - the lesson prompt (the Lesson's idea);
      - the review prompt (any idea of the group);
      - the Learn side question (the ideas of the Lesson named by `lessonNumber`; none when no Lesson is open, so only unpinned notes apply).
    - **Tickets 12 and 13**: the Regenerate line goes before the notes lines, as guide §3.6 orders them. The rewrite prompt calls `notesLines` with the Lesson's ideas.
    - The side-question step context still has no `lessonNumber`; the command resolves it to idea ids for the tutor.
  - **Web**:
    - `components/NotesForClaude.tsx` takes `session`, `busy`, `send`, `draft`, `onDraft` and `firstIdeaId`. `NoteDraft` is `{ noteId?, text, ideaId? }`; the LearnScreen holds the draft, so "📌 Add as note" can open the editor.
    - The editor stays open until the server takes the note. Save, ✎ and 🗑 are disabled while busy. "＋ Add" and "📌 Add as note" only open the editor, so they stay usable; `busyRule.test.tsx` lists them.
    - "📌 Add as note" uses `SideQuestions`' `actions` hook and prefills the simpler text, else the answer, as an "All lessons" note.
    - The right column now holds Ask Claude (50%), Notes (`.learn-notes`, at most 35%) and the glossary.
  - **Copy**: it doesn't carry Notes, since `copyPrefill` has no notes. Nothing changed for that.
  - **Tests**: `server/api/notes.test.ts`:
    - the commands and their refusals;
    - Notes in the lesson, side-question and review prompts;
    - Notes kept by Learn's Start over.
    `web/src/components/NotesForClaude.test.tsx` (7).
  - **Checked by running the app** (`--dev --fake-claude`, scratch folders): after a Learn Start over, the first Lesson went to the idea Grill marked missed. Asking a question, then "📌 Add as note" and Save, added the answer as an "All lessons" note. The three right-hand panes lay out as the guide has them.
