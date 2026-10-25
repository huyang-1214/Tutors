# 20: Rename, Compact and Clear Side questions

**What to build:** "✏ Rename" changes a Session's shown title (the folder name never changes); "🗜 Compact" shrinks Grill's Claude conversation so later calls stay small; "🧹 Clear" empties the Side question panel after an inline confirm. Spec: `.scratch/grill-mode/spec.md` (Grill and shared parts of slice 27); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.2 (Compact), UI per 04-UI.md (SessionTopBar, SideQuestions).

**Blocked by:** 10 (Side questions and glossary editing)

**Status:** ready-for-agent

- [x] Rename: inline input (max 60, Escape cancels), Save/Cancel, `renameSession` only if changed; tooltip names the unchanged folder; lists and top bar show the new title
- [x] Compact: disabled without a Claude conversation id or while busy; runs `/compact` on Grill's conversation without an output format and stores the returned id; "⏳ Compacting Claude's memory…"
- [x] Clear: disabled when empty or busy; inline "Clear N answers?" then `clearSideQuestions`; Claude's memory unaffected
- [x] API-seam tests for all three

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **renameSession** (shared command, no Claude call, so no busy state):
    - The title is trimmed and stored on `session.title`; the id and the folder never change. `store.write` re-renders `GLOSSARY.md` and `summary.md`, so the Summary file's heading shows the new title.
    - The guide gives no refusals. Mine reuse the name form's wording: blank → "Give the Session a name.", over 60 → "Keep the name to 60 characters or fewer." (409). Other folder-name rules (characters, reserved names, uniqueness) don't apply: the title is only shown.
    - "Lists show the new title": there are no Session lists yet. Ticket 14's home lists must show `session.title`, not the id.
  - **compact** (Grill command):
    - `GrillTutor.compact` calls `runner.compact` with Grill's options (`mode`, Session folder, model, Grill instructions) and Grill's conversation id; it is not a step, so it has no prompt, reply schema, retry or fake-Claude case. The id it returns is stored on Grill.
    - Refused before Grill has a Claude conversation with "Grill has no Claude conversation to compact yet." (my wording, 409, no call). A failure becomes `view.error` with Retry and keeps the old id.
    - Busy message: the server sends 02's "Compacting Claude's memory of this Grill…"; the panel shows 04's literal "⏳ Compacting Claude's memory…" rather than the busy message, so both guide lines hold.
    - The scripted runner takes an optional compact script (`createScriptedRunner(script, compactScript)`), and the test harness has `setCompact(fn)`: it returns the new id or nothing (same id), may throw, and may wait, as `gatedReply` does for steps. For ticket 16: when abort signals arrive, `tutor.compact` should pass the signal on too.
  - **clearSideQuestions** (Grill command, no Claude call): sets `sideQuestions: []` and leaves the conversation id alone; refused before Grill starts ("Grill hasn't started yet."). The simpler texts go with their answers, and `summary.md` re-renders with "None." under Side questions.
  - **Stale Side answer indexes** (ticket 11's note): commands run one at a time, so a simplify already sent finishes before the clear and its answer is then cleared, and a simplify sent after the clear for a cleared answer is refused ("There is no such Side question."). Both are tested. Left as it is: a simplify sent from a page that missed both a clear and a newer answer would land on the newer one. The page gets every view over SSE, and a new answer costs a Claude call, so that needs a page that lost its event stream; making the index unforgeable would mean changing the guide's `simplify` shape.
  - **UI**:
    - `SessionTopBar` takes `session`, `busy` (`view.busy`), `subtitle`, `send` and `children`; `send` must resolve with the view, or `null` when the server refused (all three screens pass `useSession`'s). Ticket 15's model select and theme toggle sit on the right after the screen's buttons. "✏ Rename" sits right after the title; the inline form has the input (max 60, autofocus), "Cancel", "Save". Enter saves, Escape cancels, an unchanged title (after trimming) just closes, Save is disabled when blank or while Claude is busy, and a refused title keeps the form open.
    - The Side questions header holds "Ask Claude", "🧹 Clear" and "🗜 Compact". Clear opens an inline row "Clear N answers?" (my wording for one: "Clear 1 answer?") with "Cancel" and "Clear".
    - jsdom tests: `SessionTopBar.test.tsx` (new) and `SideQuestions.test.tsx`.
  - **Not checked by running the app**: parallel implementers would collide on the dev ports, so nothing was clicked through in a browser; the API-seam and jsdom tests cover it. The CSS (`.rename-form`, `.side-questions-header`, `.side-clear-confirm`, `.side-compacting`) is unchecked by eye.
