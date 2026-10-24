# 20: Rename, Compact and Clear Side questions

**What to build:** "✏ Rename" changes a Session's shown title (the folder name never changes); "🗜 Compact" shrinks Grill's Claude conversation so later calls stay small; "🧹 Clear" empties the Side question panel after an inline confirm. Spec: `.scratch/grill-mode/spec.md` (Grill and shared parts of slice 27); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.2 (Compact), UI per 04-UI.md (SessionTopBar, SideQuestions).

**Blocked by:** 10 (Side questions and glossary editing)

**Status:** ready-for-agent

- [ ] Rename: inline input (max 60, Escape cancels), Save/Cancel, `renameSession` only if changed; tooltip names the unchanged folder; lists and top bar show the new title
- [ ] Compact: disabled without a Claude conversation id or while busy; runs `/compact` on Grill's conversation without an output format and stores the returned id; "⏳ Compacting Claude's memory…"
- [ ] Clear: disabled when empty or busy; inline "Clear N answers?" then `clearSideQuestions`; Claude's memory unaffected
- [ ] API-seam tests for all three
