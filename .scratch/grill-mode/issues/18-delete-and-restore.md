# 18: Delete and Restore

**What to build:** "🗑 delete" asks whether to also delete the folder. No (default) hides the Session, restorable with all progress; Yes deletes the folder and its Claude conversation files. Running Claude work for that Session is cancelled first; originals and the cache are never touched. "↺ Restore" lists removed Sessions to bring back, or copies a Session folder in from elsewhere into a fresh Claude conversation. A tab showing a removed Session is sent home. Spec: `.scratch/grill-mode/spec.md` (slice 16); UI per guidance/04-UI.md (DeleteSessionDialog, RestoreSessionDialog), rules per 01-PRODUCT.md §1.3 and 02-ARCHITECTURE.md §2.6.

**Blocked by:** 14 (Home lists and resume)

**Status:** ready-for-agent

- [ ] Delete dialog text, radios and buttons as the guide gives them; keep-folder sets removed-at and hides the Session from lists
- [ ] Delete-with-folder removes the Session folder and the Claude projects folder derived from its path (non-alphanumerics → dashes, case-insensitive), honouring the config-directory override
- [ ] All queued and running commands for the Session are cancelled before deletion
- [ ] Removed-Sessions endpoint and Restore dialog list removed Sessions with progress; Restore clears removed-at
- [ ] Restore from another folder validates the folder, requires a free name, copies it in, and drops each Mode's stored Claude conversation id
- [ ] The Session events stream sends `removed` and ends; the page forgets the route and goes to Grill home
- [ ] API-seam tests: keep-folder delete → restore with progress; delete-with-folder removes transcripts; restore from elsewhere; jsdom tests for both dialogs
