# 15: Model switch and dark mode

**What to build:** A model dropdown (Opus 5.5 / Sonnet 5.5) on every Session page switches the Session's model from the next Claude call, and a dark-mode toggle on every page swaps the theme and is remembered. Spec: `.scratch/grill-mode/spec.md` (slice 13); UI per guidance/04-UI.md (App shell, SessionTopBar).

**Blocked by:** 04 (Briefing)

**Status:** ready-for-agent

- [x] `setModel` updates the Session; the dropdown shows the change at once and stays usable while busy (queued server-side)
- [x] The next Claude request uses the new model (API-seam assertion on the recorded request)
- [x] Dark mode stored under the guide's localStorage key, synced across hook instances by a window event, swapping the guide's CSS variables; light by default
- [x] Session top bar shows back link, title with Directions tooltip, model select and theme toggle (no Mode switch, no End button)

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **setModel**: a shared command (`sharedCommandSchema`, `sharedCommands.ts`) with no Claude call and no `setBusy`; it rewrites `session.model`. An unknown model is a ZodError, so 400 "Invalid request.". It waits in the Session's queue like any command, and every Tutor step reads the Session at the start of its command, so the switch takes effect from the next Claude call (`server/api/model.test.ts` checks the recorded `grade` requests: Opus, then Sonnet).
  - **Quirk left as is (ticket 19)**: `SessionService.execute` clears `state.error` before every command, so a `setModel` sent while a Retry banner shows wipes the banner, as glossary edits already do.
  - **UI**:
    - New `web/src/components/ModelSelect.tsx` (labels "Opus 5.5" / "Sonnet 5.5", `aria-label="Model"`, class `model-select`) is used by both the new-Session form and the top bar; `modelLabels` left `NewSessionForm.tsx`. The old `.form-footer select` rule is now `.model-select`.
    - `SessionTopBar` now takes a required `send` (typed `(command) => unknown`) and always renders `.top-bar-actions`: the screen's buttons (`children`), then the model select, then the theme toggle. The select shows the learner's choice at once and keeps showing it until the latest switch's POST settles (the server answers only after the running command); then it shows `session.model` again, so a switch that didn't reach the server falls back to the Session's model. It never takes a busy flag, so it stays usable while Claude works.
    - The theme toggle shows "🌙" (tooltip "Dark mode") or "☀️" (tooltip "Light mode"): the tooltips are my wording, after AppNavigator's labels. It uses the existing `useDarkMode`, so it and AppNavigator's toggle stay in sync.
    - **For tickets 16, 17 and 20**: put "↺ Start over" and "⧉ Copy as new session" inside `.top-bar-actions` after `{children}` and before `<ModelSelect>` (guide 04 l.41 order); "✏ Rename" goes next to the title, outside `.top-bar-actions`.
  - **Dark mode** was already built by ticket 02 (key `grill-tutor-dark-mode`, window event `grill-tutor-dark-mode-change`, the ten variables on `.app` / `.app.dark`, light by default); I checked it against guide 04 l.25 and changed nothing. `SessionTopBar.test.tsx` now covers the light default, the cross-instance sync (the top-bar toggle flips AppNavigator's) and the stored value. The variable swap itself is CSS only and isn't tested.
  - **Not checked by running the app**: other implementers were building in parallel and would have collided on the dev ports, so this ticket rests on the API tests (`model.test.ts`) and the jsdom tests (`SessionTopBar.test.tsx`). A click-through of the select during a running grade and of the theme toggle is still worth doing on the integration branch.
