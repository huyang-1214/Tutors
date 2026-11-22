# Model and Effort as Settings, and editable Directions

Status: ready-for-agent

## Problem Statement

Each Session keeps its own Claude model. It is picked on the new-Session form and can be switched in the Session top bar, and every call runs at Effort `high`. The learner can't set the model once for the whole app, so changing it means changing it in each Session. They can't choose the Effort at all. The model options are also hard-coded (Opus 5.5, Sonnet 5.5, Fable 5.1), so Fable 5.2 has come out but the app still offers Fable 5.1.

Directions lock once a Session starts. A learner whose focus has changed can't tell Claude, so Lessons written later still follow the old Directions.

## Solution

**Model** and **Effort** become Settings that cover the whole app, changed on the Settings page. Every Claude call in every Session uses them, including Sessions made earlier. A change applies from the next Claude call, so a learner can write one Lesson on one model and the next on another. The options come from the **Model list**: the models the learner's Claude login offers, with the Efforts each supports. The Agent SDK fetches the list only when the learner presses **Update models**. The per-Session model goes away.

**Directions** can be edited at any Stage from the Session top bar. A change applies to everything Claude writes from then on, in either Mode. Nothing already written is rewritten.

See [ADR 0010](../../docs/adr/0010-model-and-effort-are-app-settings-from-the-claude-login.md).

## User Stories

1. As a learner, I want to choose the Model on the Settings page, so that I set it once for the whole app.
2. As a learner, I want the Model to apply to Sessions I made before, so that I don't have to change each one.
3. As a learner, I want a change of Model to apply from the next Claude call, so that I can write one Lesson on one model and the next on another.
4. As a learner, I want a Claude call that is already running to finish on the model it started with, so that nothing changes halfway through a reply.
5. As a learner, I want every Claude call to use the Model and Effort, so that I always know what is doing the work. That covers Lessons, the Briefing, Rounds, Verdicts, Hints, Side questions, Simplify, Translations and compacting.
6. As a learner, I want to choose the Effort, so that I can trade speed and cost against depth.
7. As a learner, I want the Effort choices to be only those the chosen Model supports, so that I can't pick one that won't work.
8. As a learner, I want the Effort control hidden when the Model doesn't support effort at all, so that the page doesn't offer a choice with no effect.
9. As a learner, I want Effort to fall back to `high` when I switch to a Model that lacks my Effort, or to the Model's own default when `high` isn't offered either, so that switching never leaves me on an Effort that won't work.
10. As a learner, I want Model and Effort remembered between launches, so that I set them once.
11. As a learner, I want the Model choices to come from my Claude login, so that new models appear without the app being changed.
12. As a learner, I want the list fetched only when I press "Update models", so that the app never makes calls I didn't ask for.
13. As a learner, I want to see when the list was last updated, so that I know whether it might be out of date.
14. As a learner, I want to start on Opus 5.5 at `high`, with a hint to press "Update models", before I've ever updated, so that the app works from the start and I know how to see more models.
15. As a learner, I want the list's default row to be my Model when I've never chosen one, so that I start on what my login recommends.
16. As a learner, I want an alias row (such as "Default (recommended)" or `opus`) kept as an alias, so that it follows new releases by itself.
17. As a learner, I want to see which model an alias row currently points to, so that I know what I'm using.
18. As a learner, I want my Model switched to the list's default, with a one-line notice, when an update no longer offers it, so that I'm never left on a model that's gone.
19. As a learner, I want a failed update to leave my list and Settings unchanged and show the error beside the button, so that a network problem costs me nothing.
20. As a learner, I want a call that fails because the Model is no longer offered to tell me to choose another Model in Settings, so that I know how to fix it.
21. As a learner, I want the new-Session form and the Session top bar to have no model picker, so that there is one place to choose.
22. As a learner, I want my existing Sessions, including one made on Fable 5.1, to load as before, so that nothing is lost.
23. As a learner, I want "Copy as new session" to keep working without a model, so that copies follow the Setting like everything else.
24. As a learner, I want to edit a Session's Directions at any Stage, so that I can change my focus without starting again.
25. As a learner, I want a Directions change to apply to everything Claude writes from then on, in both Modes, so that the next Lesson, the next Round, Hints and Side questions follow it.
26. As a learner, I want what's already written to stay as it is, including the Briefing and Key ideas, so that editing Directions never rewrites my progress.
27. As a learner, I want a Lesson written again after a change to follow the new Directions, so that I can refresh a Lesson for my new focus.
28. As a learner, I want Claude told that the Directions changed, so that it doesn't keep following the old ones from earlier in the conversation.
29. As a learner, I want the Directions saved without a confirmation, so that editing is quick.
30. As a learner, I want the Grill Summary and a Copy to use the current Directions, so that they match what I study by now.
31. As a learner, I want the new-Session form to say only the name and Documents lock, so that it is truthful.
32. As a learner, I want every new label, hint, notice and error in English and Chinese, so that the app matches my Language.

## Implementation Decisions

- **Domain words** (GLOSSARY): Model, Model list and Effort (the Settings); Directions can change at any Stage. They are already written into the glossary.
- **Settings file** (`settings.json`, `settingsFileSchema`), new optional keys:
  - `model`: a string, the chosen row's `value` exactly as the list gave it (for example `default`, `opus` or `claude-fable-5-2`);
  - `effort`: one of `low`, `medium`, `high`, `xhigh` or `max`;
  - `modelList`: `{ updatedAt, models: [{ value, displayName, description, resolvedModel?, supportsEffort, supportedEffortLevels }] }`, saved from the last successful update.
  - As with the other keys, a value that doesn't fit is dropped alone and the default stands in.
- **Settings store**:
  - `model()` and `effort()` give the values to use now. They are read at the start of each Claude call and never kept, as `quizLength()` is.
  - `modelList()` gives the saved list, or the **built-in list** when none is saved. The built-in list has one row: `claude-opus-5-5`, "Opus 5.5", which supports effort `high` only.
- **Resolving the Model and Effort** (pure, shared): given the saved `model`, the saved `effort` and the list, give the Model and Effort to use.
  - **Model:** the saved `model` if it's in the list. Otherwise the list's default row: the row whose `value` is `default`, or the first row when there is none.
  - **Effort:** the saved `effort` if the Model supports it, else `high` if it is offered, else none (the SDK's own default). It is always none when the Model has `supportsEffort: false`.
  - The store, the Settings page and the update use this one rule.
- **Claude calls**:
  - `conversationRequest` (`modeSteps.ts`) and the translator take `model` and `effort` from the Settings store, not from the Session.
  - `claudeEffort` (`stepCaller.ts`) goes away. `RequestBase.effort` becomes optional, and the SDK runner leaves `effort` out when it is none.
  - A call reads both once, when it starts, so a running call keeps them.
- **Fetching the Model list**:
  - `ClaudeRunner` gains `listModels(): Promise<ModelInfo[]>`. The SDK runner opens a `query()` with a streaming prompt that never sends a message, awaits `supportedModels()`, then closes it. No message is sent, so no turn is spent.
  - The scripted and fake runners return a fixed list that includes an alias row and a model without effort.
  - Check against the real SDK, in the opt-in live test, that this sends nothing and that the rows carry `supportedEffortLevels`.
- **API** (`settingsRoutes.ts`):
  - `GET /api/settings` adds:
    - `model` and `effort`, as resolved;
    - `modelList`: the rows and `updatedAt`, with `updatedAt` null for the built-in list.
  - `PUT /api/settings` accepts `model` and `effort`, and refuses with 400:
    - a `model` that isn't in the list;
    - an `effort` the Model doesn't support.

    A `model` change on its own also saves the effort that the fallback rule gives.
  - `POST /api/settings/models` runs `listModels()`.
    - **On success:** it saves the list and `updatedAt`, resolves the Model and Effort against it, and returns the settings. It also returns a `notice` when the saved Model is no longer offered (it names the old model and the new one). Any Effort change is saved.
    - **On failure:** it saves nothing and answers 502 with the error message.
  - An update waits behind no Session call, and a call that is running is unaffected.
- **Settings page** (`SettingsPage.tsx`):
  - A **Model** row: a select of the list's `displayName`s, saved on change. A row whose `resolvedModel` differs from its `value` shows it: "Default (recommended) · claude-opus-5-5".
  - An **Effort** row: a select of the Model's `supportedEffortLevels`, hidden when it supports none.
  - An **Update models** button. Beside it is "Last updated <date>", or, with the built-in list, "Press Update models to see every model your login offers". The button is disabled while an update runs.
  - The one-line `notice` after an update, and the error after a failed one ("Couldn't update models: …").
  - All of it in both Languages.
- **Session no longer has a model**:
  - `model` is removed from these schemas:
    - `sessionSchema`. Its `z.object` strips the key, so old `session.json` files load, including Fable 5.1 ones, and the key goes on the next write.
    - `newSessionFieldsSchema` and `copyPrefillSchema`.
  - The `setModel` shared command is removed.
  - `modelSchema`/`Model` and `ModelSelect.tsx` go away, as do the pickers on `NewSessionForm.tsx` and `SessionTopBar.tsx`.
- **Retired model**: when a Claude call fails and the SDK's error says the model is unavailable or unknown, the error the learner sees gains "Choose another Model in Settings (try Update models)". Nothing switches by itself.
- **Directions**:
  - A new shared command `{ type: "setDirections", directions }` saves the trimmed text on the Session at any Stage.
    - It waits behind a running Claude call, as `renameSession` and the old `setModel` did.
    - It refuses text longer than a new `maxDirectionsLength`. The new-Session form gets the same limit.
  - Every prompt that sends `directionsLine(session)` uses the current Directions, so the next Lesson, Review lesson, Round and Hint follow it.
  - The Session records `directionsChangedAt`. The first message of each Mode's Claude conversation after a change says once: "The learner changed their Directions; follow these from now on: …". Prompts that already carry `directionsLine` still say it, so Claude can't miss it.
  - Nothing already written is rewritten: the Briefing, Key ideas, Lessons, Quizzes, Rounds and Summary history stay. A Lesson written again uses the new Directions.
  - The Grill Summary (`markdown.ts`) and Copy prefill already read `session.directions`, so they show the current text.
- **Session top bar**:
  - The "🔒 Directions" tooltip on the title becomes a "✏ Directions" link-button by "✏ Rename". It opens an editor holding the current text, and saves on Save with no confirmation.
  - The tooltip shows "Directions: …" without the lock.
- **New-Session form**: the note becomes "Name and documents lock once you start." (`home.lockNote`, both Languages).
- **Guides**: product (Settings, Directions), architecture (settings.json keys, the API, Session shape), Claude integration (model and effort per call, `listModels`, the Directions-changed line), UI (Settings rows, top bar, exact English labels).

## Testing Decisions

- Tests check behaviour seen from outside: what the API returns and saves, and what the learner sees. They don't check internal structure.
- **API seam** (scripted runner, `createTestApp`), covering:
  - **Defaults:** with no `modelList`, the built-in list, Opus 5.5 at `high`.
  - **Update models:** saves the list and `updatedAt`. It resolves to the default row when no Model was chosen, and switches with a `notice` when the saved Model is gone. A failed update changes nothing and answers 502.
  - **PUT:** a Model not in the list or an unsupported Effort is refused. A Model change applies the Effort fallback. Both are remembered across `restart()`.
  - **Every Claude call uses the Setting:** a Lesson, a Round, a Side question and a Translation each run with the Model and Effort saved at their start. A change during a gated call doesn't affect that call and applies to the next one.
  - **Effort left out:** no effort reaches the runner for a Model without effort.
  - **Old Sessions:** a `session.json` with `model: "claude-fable-5-1"` loads, and the key is gone after a write.
  - **`setDirections`:**
    - it is saved and remembered;
    - it waits behind a running call;
    - the next Lesson's and Round's prompts carry the new Directions, plus the changed-Directions line once;
    - the Briefing and earlier Lessons are unchanged;
    - text over the limit is refused.
  - **Copy:** the prefill has the current Directions and no model.
  - Prior art: `model.test.ts` (replaced), `settings.test.ts`, `copy.test.ts`, `renameCompactClear.test.ts`.
- **Pure unit tests:** the Model and Effort resolution rule. Cover a saved Model present or missing, a default row present or absent, the Effort supported or not, `high` offered or not, and `supportsEffort: false`.
- **Component tests** (jsdom, Testing Library), each in English and in Chinese (`renderInChinese`):
  - **Settings page:** the Model and Effort rows, the alias label, the Effort row hidden, the update button's states, the hint, the last-updated line, the notice and the error.
  - **Top bar:** no model picker, and "✏ Directions" opening the editor and saving.
  - **New-Session form:** no model picker, and the new lock note.
  - Prior art: `SettingsPage.test.tsx`, `SessionTopBar.test.tsx`, `NewSessionForm.test.tsx`.
- **Opt-in live test:**
  - `listModels()` on the real login returns rows with `displayName` and `supportedEffortLevels`, and sends no message;
  - a call runs at a chosen Effort.

## Out of Scope

- **Per-Session or per-Mode models:** the Model and Effort are app-wide only, with no override.
- **Per-task models:** no separate Model for Lessons, judging or Translation.
- **Recording the model:** Lessons, Rounds and Answers don't record which model or Effort wrote them.
- **Automatic list updates:** none at launch, on a timer or after a failure.
- **Fast mode, adaptive thinking and thinking budgets:** only Effort is offered.
- **Rewriting on a Directions change:** nothing already written is rewritten, and the Briefing and Key ideas aren't rebuilt.
- **Directions history:** earlier Directions aren't kept.
- **Name and Documents:** they stay locked once a Session starts.

## Further Notes

- The learner chose the manual "Update models" button over fetching the list at launch, so the app never makes calls they didn't ask for. Opus 5.5 at `high` is the only built-in row because that is what runs today.
- Fable 5.2 appears the first time the learner presses Update models. There is no hard-coded migration from Fable 5.1, because a Session's stored model is simply dropped.
- Tickets: `.scratch/model-and-directions/issues/01..04`. 01 and 04 can be built in parallel; 02 and 03 need 01.
