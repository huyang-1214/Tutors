# 02: Update models fetches the Model list from the Claude login

**What to build:** On the Settings page, "Update models" fetches the models the learner's Claude login offers, with each one's Efforts, through the Agent SDK. No message is sent. The Model list is fetched only when the button is pressed. After an update the Model and Effort rows offer those models, alias rows show which model they point to, and Fable 5.2 appears. Spec: `.scratch/model-and-directions/spec.md` (Fetching the Model list, API `POST /api/settings/models`, Settings page); ADR 0010.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] The Claude runner can list models. The real one opens an SDK query with a streaming prompt that never sends a message, reads `supportedModels()`, then closes it. The scripted and fake runners return a fixed list that includes an alias row and a model without effort.
- [x] `POST /api/settings/models` lists the models, saves the list with `updatedAt`, and resolves the Model and Effort against it. It saves any change and answers with the settings.
  - If the saved Model is no longer offered, the answer carries a `notice` naming the old and the new Model.
  - On failure it saves nothing and answers 502 with the error message.
  - A Session call that is running is unaffected.
- [x] Settings page:
  - an "Update models" button, disabled while it runs;
  - beside it "Last updated <date>", which replaces the built-in-list hint;
  - a row whose resolved model differs from its value shows both ("Default (recommended) · claude-opus-5-5");
  - the Effort choices follow the chosen Model, with the row hidden when it supports none;
  - the notice after an update, and "Couldn't update models: …" after a failed one;
  - every string in both Languages.
- [x] API tests:
  - an update saves the list and is remembered after a restart;
  - the default row is chosen when no Model was;
  - a saved Model that's gone switches with a notice;
  - the Effort fallback applies;
  - a failed update changes nothing.

  Component tests in English and Chinese for every state above.
- [x] Opt-in live test: on the real login, listing models returns rows with display names and supported Effort levels, and spends no turn.
- [x] Guides: 02 (the endpoint, `modelList`), 03 (listing models), 04 (the button, last-updated line, alias label, notice, error, exact English labels).

## Comments

- 2026-11-22: Built.
  - **Runner** (`server/claude/runner.ts`): `ClaudeRunner` gains `listModels(): Promise<ModelInfo[]>` (our `ModelInfo`, `shared/schemas.ts`).
    - `sdkRunner.listModels()` opens `query()` with a hand-made `AsyncIterable<SDKUserMessage>` prompt that never yields and ends once the list is read (a yield-less generator fails the `require-yield` lint), `cwd: tmpdir()`, `settingSources: ["user"]`, no tools, `permissionMode: "dontAsk"`, `strictMcpConfig`. It awaits `supportedModels()`, then ends the prompt and calls `close()`. It doesn't go through `runQuery`, so ticket 03's model_not_found watch doesn't touch it.
    - It fails after 60 s with "Claude didn't list the models within 60 seconds.", so the button can't stay disabled forever.
    - SDK rows are mapped by `modelInfoOf`: a missing `supportsEffort` becomes `false`, a missing `supportedEffortLevels` becomes `[]`, a level not in `effortSchema` is dropped, an empty `displayName` becomes the `value`, and the extra SDK fields (`supportsFastMode`, ...) are left out.
    - `createScriptedRunner(script, compactScript?, modelsScript?)`: the third argument (`type ModelsScript`) scripts the listing, which may throw. It defaults to `fakeModelList` (exported from `scriptedRunner.ts`): Default (recommended) (`default`, resolving to `claude-opus-5-5`, every Effort), Sonnet 5.5 (low to high), Fable 5.2 (low, max) and Haiku 5 (no effort). The same content as `testModelList`. Fake-Claude mode gets it with no change to `main.ts`.
  - **Schema** (`shared/schemas.ts`): `modelsUpdatedSchema` / `type ModelsUpdated` = `settingsSchema` plus `notice?: { from, to }`.
  - **Route** (`server/api/settingsRoutes.ts`): `createSettingsRoutes(settings, runner: Pick<ClaudeRunner, "listModels">)`. `app.ts` passes `deps.runner`. `POST /api/settings/models`:
    - It parses the rows with `modelInfoSchema.array()`. An empty list throws `server.noModelsOffered`. Either failure, or the runner's, answers 502 `{ error: message }` and saves nothing.
    - On success it saves `{ modelList: { updatedAt: new Date().toISOString(), models }, model?, effort? }` in one save. `model` is written only if one was saved before, `effort` likewise, each with the value `resolveModelChoice(settings.read(), models)` gives. So a learner who never chose keeps following the default row, and an Effort that resolves to none is written as absent.
    - It answers `current()` plus `notice` when a saved `model` differs from the resolved one. `from` is its `displayName` in the list before the update (the built-in list gives "Opus 5.5"), else the raw value. `to` is the new row's `displayName`. The switched Model is saved, so the notice shows only once.
    - It takes no Session queue, so a running call keeps its request's Model (tested with a gated grade).
  - **Strings**:
    - `server.noModelsOffered` "Your Claude login offered no models." / 你的 Claude 登录没有提供任何模型。
    - `shell.updateModels` "Update models" / 更新模型.
    - `shell.modelListUpdated(date)` "Last updated <date>" / 上次更新：<date>.
    - `shell.modelSwitched(from, to)` "<from> is no longer offered, so the Model is now <to>." / 你的登录不再提供 <from>，模型已换成 <to>。
    - `shell.modelUpdateFailed(problem)` "Couldn't update models: <problem>" / 无法更新模型：<problem>.
  - **Web**: `updateModels()` in `web/src/api.ts`. On the Settings page, `modelListBuiltIn`'s line became a `settings-row` holding the button and a muted span. The span shows the hint, or `modelListUpdated(localDate(updatedAt))` (YYYY-MM-DD in the learner's time zone).
    - While an update runs, the button and both Model selects are disabled (the button is also disabled during a PUT).
    - The outcome is kept as `{ notice }` or `{ failure }` and rendered on each render, so a Language switch re-words it. It shows under the row: the notice as `muted`, the failure as `problem`, worded by `problemOf` (so "The server didn't respond." when no answer came). It stays until the next update.
  - **Tests**:
    - `server/api/updateModels.test.ts`: saved with `updatedAt` and remembered after restart, the default row, the first row with no default, a kept Model, a gone Model with notice (and no repeat notice), the old Model named from the built-in list, three Effort fallbacks, two 502 cases with the file untouched, and the running call unaffected.
    - A `listModels` test in `scriptedRunner.test.ts`.
    - The "Update models button" block in `SettingsPage.test.tsx`, in English and Chinese.
    - `testApp.ts` gains `setModels(script)` and `updateModels(app)`. `saveModelList` stays for setup.
  - **Live test** (`sdkRunner.live.test.ts`): "lists the login's models with display names and Effort levels, sending no message". To show no turn was spent, it checks that every conversation `listSessions({ dir: tmpdir() })` gained has no messages. It wasn't run here, because it needs the real Claude login.
- 2026-11-22: Review fixes. The route only parses, calls and maps errors: the Settings store's `saveModelList(models)` saves the list with the Model and Effort `modelListChange` (`shared/modelChoice.ts`) resolves and answers the notice. The 60 s timeout is a `ModelListTimeoutError`, worded by the route in the Language (`server.modelListTimedOut`: "Claude didn't list the models within 60 seconds." / "Claude 没有在 60 秒内列出模型。"). The listing sets `persistSession: false` and `settings: { disableAllHooks: true }` (managed hooks still run), and keeps `settingSources: ["user"]`. The live test now checks that no transcript is left, and that a call's tools ran at the chosen Effort (a PreToolUse hook's `effort.level`). New tests: the timeout in both Languages, the empty list in Chinese.
