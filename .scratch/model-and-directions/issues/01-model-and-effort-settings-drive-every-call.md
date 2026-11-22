# 01: Model and Effort Settings drive every Claude call

**What to build:** The learner sets the Model and Effort once, on the Settings page, and every Claude call in every Session uses them from its start. That includes Sessions made before. There is no per-Session model any more. Until ticket 02 adds "Update models", the Model list is the built-in one: Opus 5.5, which supports Effort `high` only. Spec: `.scratch/model-and-directions/spec.md` (Settings file, Settings store, Resolving the Model and Effort, Claude calls, Session no longer has a model, Settings page minus the update parts); ADR 0010.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `settings.json` gains optional `model`, `effort` and `modelList`, with the store's dropped-key rule for values that don't fit. The store gives `model()`, `effort()` and `modelList()`; with no saved list, `modelList()` gives the built-in one.
- [ ] The resolution rule (pure, shared) gives the Model and Effort to use from the saved `model`, the saved `effort` and a list.
  - Model: the saved Model if it's in the list, else the row whose value is `default`, else the first row.
  - Effort: the saved Effort if the Model supports it, else `high` if offered, else none. Always none for a Model without effort.
  - Unit tests cover every branch.
- [ ] `GET /api/settings` includes the resolved `model` and `effort`, and the `modelList` (`updatedAt` null for the built-in list). `PUT /api/settings` accepts `model` and `effort`.
  - It refuses with 400, changing nothing, a Model not in the list or an Effort the Model doesn't support.
  - A Model change on its own saves the Effort the fallback gives.
  - Both are remembered after a restart.
- [ ] Every Claude call, including the Briefing, Lessons, Rounds, grading, Hints, Side questions, Simplify, Translation and compacting, reads the Model and Effort from the Settings once, when it starts.
  - The fixed `high` goes away.
  - No effort is sent when it is none.
  - A change during a running call applies from the next call (API test with a gated reply).
- [ ] The per-Session model is gone:
  - no model on the Session, the new-Session fields or the Copy prefill;
  - no `setModel` command;
  - no model picker on the new-Session form or the Session top bar;
  - no hard-coded model enum.

  A `session.json` with `model: "claude-fable-5-1"` still loads, and the key is gone after the next write.
- [ ] Settings page:
  - a Model row (a select of the list's display names) and an Effort row (a select of the Model's Efforts, hidden when it supports none), each saved on change;
  - under them the hint "Press Update models to see every model your login offers", shown while the list is the built-in one;
  - every string in both Languages.

  Component tests in English and Chinese.
- [ ] Guides: 01 (Settings), 02 (settings.json keys, API, Session shape), 03 (model and effort per call), 04 (Settings rows, top bar and form without the picker, exact English labels).
