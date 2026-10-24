# 15: Model switch and dark mode

**What to build:** A model dropdown (Opus 5.5 / Sonnet 5.5) on every Session page switches the Session's model from the next Claude call, and a dark-mode toggle on every page swaps the theme and is remembered. Spec: `.scratch/grill-mode/spec.md` (slice 13); UI per guidance/04-UI.md (App shell, SessionTopBar).

**Blocked by:** 04 (Briefing)

**Status:** ready-for-agent

- [ ] `setModel` updates the Session; the dropdown shows the change at once and stays usable while busy (queued server-side)
- [ ] The next Claude request uses the new model (API-seam assertion on the recorded request)
- [ ] Dark mode stored under the guide's localStorage key, synced across hook instances by a window event, swapping the guide's CSS variables; light by default
- [ ] Session top bar shows back link, title with Directions tooltip, model select and theme toggle (no Mode switch, no End button)
