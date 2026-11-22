# 01: Model and Effort Settings drive every Claude call

**What to build:** The learner sets the Model and Effort once, on the Settings page, and every Claude call in every Session uses them from its start. That includes Sessions made before. There is no per-Session model any more. Until ticket 02 adds "Update models", the Model list is the built-in one: Opus 5.5, which supports Effort `high` only. Spec: `.scratch/model-and-directions/spec.md` (Settings file, Settings store, Resolving the Model and Effort, Claude calls, Session no longer has a model, Settings page minus the update parts); ADR 0010.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] `settings.json` gains optional `model`, `effort` and `modelList`, with the store's dropped-key rule for values that don't fit. The store gives `model()`, `effort()` and `modelList()`; with no saved list, `modelList()` gives the built-in one.
- [x] The resolution rule (pure, shared) gives the Model and Effort to use from the saved `model`, the saved `effort` and a list.
  - Model: the saved Model if it's in the list, else the row whose value is `default`, else the first row.
  - Effort: the saved Effort if the Model supports it, else `high` if offered, else none. Always none for a Model without effort.
  - Unit tests cover every branch.
- [x] `GET /api/settings` includes the resolved `model` and `effort`, and the `modelList` (`updatedAt` null for the built-in list). `PUT /api/settings` accepts `model` and `effort`.
  - It refuses with 400, changing nothing, a Model not in the list or an Effort the Model doesn't support.
  - A Model change on its own saves the Effort the fallback gives.
  - Both are remembered after a restart.
- [x] Every Claude call, including the Briefing, Lessons, Rounds, grading, Hints, Side questions, Simplify, Translation and compacting, reads the Model and Effort from the Settings once, when it starts.
  - The fixed `high` goes away.
  - No effort is sent when it is none.
  - A change during a running call applies from the next call (API test with a gated reply).
- [x] The per-Session model is gone:
  - no model on the Session, the new-Session fields or the Copy prefill;
  - no `setModel` command;
  - no model picker on the new-Session form or the Session top bar;
  - no hard-coded model enum.

  A `session.json` with `model: "claude-fable-5-1"` still loads, and the key is gone after the next write.
- [x] Settings page:
  - a Model row (a select of the list's display names) and an Effort row (a select of the Model's Efforts, hidden when it supports none), each saved on change;
  - under them the hint "Press Update models to see every model your login offers", shown while the list is the built-in one;
  - every string in both Languages.

  Component tests in English and Chinese.
- [x] Guides: 01 (Settings), 02 (settings.json keys, API, Session shape), 03 (model and effort per call), 04 (Settings rows, top bar and form without the picker, exact English labels).

## Comments

- 2026-11-22: Built.
  - **Schemas** (`shared/schemas.ts`, just before `settingsSchema`):
    - `effortSchema = z.enum(["low", "medium", "high", "xhigh", "max"])`, `type Effort`. It replaces the old `EffortLevel` in `runner.ts`.
    - `modelInfoSchema` (`type ModelInfo`): `{ value, displayName, description, resolvedModel?, supportsEffort, supportedEffortLevels: Effort[] }`. The SDK's own `ModelInfo` has `supportsEffort?` and `supportedEffortLevels?` optional; ours are required, so ticket 02 maps a missing one to `false` / `[]` when it saves the list.
    - `modelListSchema` (`type ModelList`): `{ updatedAt: string | null, models: ModelInfo[] }`, at least one row. `updatedAt` is null only for the built-in list.
    - `settingsSchema` gains `model: string`, `effort?: Effort` and `modelList: ModelList`. `settingsChangeSchema` is `settingsSchema.omit({ modelList: true }).partial()` plus the non-empty refine, so PUT takes `model` and `effort` but never the list.
    - `settingsFileSchema` gains `model?`, `effort?` and `modelList?` (with `updatedAt` a datetime, never null). A bad value is dropped alone by the store's existing rule.
    - Gone: `modelSchema`, `type Model`, `model` on `sessionSchema`, `newSessionFieldsSchema` and `copyPrefillSchema`, and the `setModel` shared command.
  - **The rule** (`shared/modelChoice.ts`):
    - `builtInModelList: ModelList`: one row, `claude-opus-5-5`, "Opus 5.5", description "Claude Opus 5.5", `supportsEffort: true`, `supportedEffortLevels: ["high"]`, `updatedAt: null`.
    - `type ModelChoice = { model: string; effort: Effort | undefined }`.
    - `resolveModelChoice(chosen: Partial<ModelChoice>, models: readonly ModelInfo[]): ModelChoice`. It throws on an empty list, which the schemas never allow.
    - `effortFor(row: ModelInfo, chosen: Effort | undefined): Effort | undefined`: the Effort half on its own.
    - **Ticket 02:** after saving the list, `resolveModelChoice(settings.read(), list.models)` gives the new Model and Effort. If its `model` differs from the saved `model`, that is the notice case. Save `{ modelList, model, effort }` in one `settings.save(...)`, and don't save `model` when none was chosen before.
  - **Store** (`server/settings/settingsStore.ts`):
    - `modelList(): ModelList`: the saved list or `builtInModelList`, a fresh copy each call.
    - `model(): string` and `effort(): Effort | undefined`: the saved values resolved against `modelList()` on every read. Never keep them.
    - "None" is `undefined` everywhere. The JSON just leaves `effort` out, and so do the request and the SDK options.
  - **Routes** (`server/api/settingsRoutes.ts`):
    - GET answers `{ language, quizLength, grillFormats, textSize, model, effort?, modelList }`.
    - PUT takes `model` and/or `effort` beside the other saved Settings and writes them all in one save.
    - A `model` sent on its own is saved with `effortFor(row, settings.read().effort)`, so the saved Effort can be dropped (written as absent).
    - An `effort` sent on its own is checked against the current resolved Model, and the `model` key isn't written.
    - Refused with 400 "Invalid request.", saving nothing (not even the Language in the same body): a `model` not in the list, or an `effort` that the Model (the new one, else the current one) doesn't support, including any Effort on a Model with `supportsEffort: false`.
    - **Ticket 02:** add `POST /api/settings/models` in the same file and answer with the same `current()` shape (plus `notice`).
  - **Claude calls**:
    - `CallSettings = { language(), model(), effort() }` (`server/claude/runner.ts`). The Settings store fits it, and `server/app.ts` passes `{ language, model, effort }` from it.
    - `createModeSteps(runner, setup, settings)`, `createLearnTutor(runner, settings, quizLength)`, `createGrillTutor(runner, settings, grillFormats)` and `createTranslator(runner, settings: Pick<CallSettings, "model" | "effort">)` take it in place of the old `language` getter.
    - `conversationRequest(setup, settings, call)` reads all three once as each call starts. `callStep`'s retry reuses that request, so it keeps them.
    - `RequestBase` has `model: string` and `effort?: Effort`. `claudeEffort` is gone.
    - `sdkRunner` spreads `effort` in only when it is set.
    - **Ticket 02:** `ClaudeRunner` gains `listModels()`. The scripted runner (`server/claude/scriptedRunner.ts`) is built in `testApp.ts` and in fake-Claude mode.
    - **Ticket 03:** the SDK's model error surfaces through `runner.run`/`runner.compact` in `stepCaller.ts` and `modeSteps.ts`. `request.model` is the value that failed.
  - **Strings** (`shell.*`, both Languages):
    - `modelRow` "Model" / 模型 (it replaces the old `shell.model`).
    - `modelAlias(displayName, resolvedModel)` "<name> · <model>".
    - `modelListBuiltIn` "Press Update models to see every model your login offers" / 按“更新模型”即可看到你的 Claude 登录提供的所有模型. **Ticket 02:** the Chinese button label must be 更新模型 to match.
    - `effortRow` "Effort" / 努力程度.
    - `effortNames: Record<Effort, string>`: Low / Medium / High / Extra high / Max, and 低 / 中 / 高 / 超高 / 最高.
    - `effortModelDefault` "Model default" / 模型默认.
    - `modelHelp` "Every Claude call in every session uses these, from the next call on. A higher effort goes deeper but is slower."
  - **Settings page** (`web/src/screens/SettingsPage.tsx`):
    - After the Grill question formats row come: `<select id="settings-model">` labelled "Model"; `<select id="settings-effort">` labelled "Effort"; the `modelHelp` line; and, while `modelList.updatedAt === null`, the `modelListBuiltIn` line.
    - The page keeps `{ model, effort, modelList }` from every GET/PUT answer in one state (`modelSettingsOf`). **Ticket 02:** set it from the POST answer the same way, and put the button and the "Last updated" line where `modelListBuiltIn` is now.
  - **Test helpers** (`server/api/testApp.ts`):
    - `setModel(app, { model?, effort? })` sends the PUT.
    - `testModelList`: a `default` alias row resolving to `claude-opus-5-5` with every Effort, Sonnet 5.5 (low–high), Fable 5.2 (low, max) and Haiku 5 (no effort).
    - `saveModelList(app, models?, updatedAt?)` writes the list into settings.json and restarts, standing in for an update. Ticket 02 can switch these tests to the real POST, or keep the helper for setup.
    - `postSession` takes no `model`.
  - **Decisions where the spec was silent**:
    - The built-in row's `description` is "Claude Opus 5.5" (no screen shows it yet).
    - Effort "none" is an absent key, not `null`, in the GET answer, the request and the SDK options.
    - A Model offering Efforts but neither the saved one nor `high` resolves to none. The Effort select then starts with a "Model default" option, chosen, which goes away once a level is picked. The select stays shown, because the Model does support levels.
    - An Effort-only PUT doesn't write `model`, so a learner who never chose a Model keeps following the list's default row.
    - The "Press Update models…" hint sits under both rows, after a help line, as the spec says "under them".
    - The old `model.test.ts` is replaced by `server/api/modelSettings.test.ts`. The reliability test that retried "with the model switched to" now retries on the Model chosen in Settings, and the "calls no Claude" examples use a rename instead of `setModel`.
  - **Tests**:
    - `shared/modelChoice.test.ts`: every branch of the rule.
    - `server/api/modelSettings.test.ts`: defaults, dropped keys, PUT and its refusals, the fallback, restart, every call kind on the Setting, no Effort sent, the gated call, and an old Fable 5.1 `session.json`.
    - The "Model and Effort rows" block in `web/src/screens/SettingsPage.test.tsx`, in English and Chinese.
    - The no-picker tests in `SessionTopBar.test.tsx` and `NewSessionForm.test.tsx`.
    - Every full-Settings expectation in `settings.test.ts` gains `...builtInModel`.
