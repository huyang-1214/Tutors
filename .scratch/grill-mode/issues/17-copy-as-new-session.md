# 17: Copy as new session

**What to build:** "⧉ Copy as new session" (from the home list, the Session top bar and the Finished screen) opens the new-Session form prefilled with the original's Directions, model and Documents, each keepable or droppable, more addable, and a suggested name "<original> copy", "<original> copy (2)"…; Start creates a new Session with fresh progress. Spec: `.scratch/grill-mode/spec.md` (slice 15); API per guidance/02-ARCHITECTURE.md §2.5 (copy-prefill, create with kept file names), UI per 04-UI.md (copy banner).

**Blocked by:** 14 (Home lists and resume)

**Status:** ready-for-agent

- [ ] Copy prefill endpoint returns the original id, suggested name, Directions, model and Document names with hashes
- [ ] Home in copy mode shows the "Copy as new session" heading and banner; no Sessions folder bar
- [ ] Kept Documents are copied from the original Session (no re-upload), dropped ones left out, new drops added; conversions come from the cache
- [ ] The new Session records where it was copied from; its Grill progress starts fresh; the original is untouched
- [ ] API-seam test: copy keeping one Document, dropping one, adding one
