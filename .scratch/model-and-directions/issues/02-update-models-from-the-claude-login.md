# 02: Update models fetches the Model list from the Claude login

**What to build:** On the Settings page, "Update models" fetches the models the learner's Claude login offers, with each one's Efforts, through the Agent SDK. No message is sent. The Model list is fetched only when the button is pressed. After an update the Model and Effort rows offer those models, alias rows show which model they point to, and Fable 5.2 appears. Spec: `.scratch/model-and-directions/spec.md` (Fetching the Model list, API `POST /api/settings/models`, Settings page); ADR 0010.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The Claude runner can list models. The real one opens an SDK query with a streaming prompt that never sends a message, reads `supportedModels()`, then closes it. The scripted and fake runners return a fixed list that includes an alias row and a model without effort.
- [ ] `POST /api/settings/models` lists the models, saves the list with `updatedAt`, and resolves the Model and Effort against it. It saves any change and answers with the settings.
  - If the saved Model is no longer offered, the answer carries a `notice` naming the old and the new Model.
  - On failure it saves nothing and answers 502 with the error message.
  - A Session call that is running is unaffected.
- [ ] Settings page:
  - an "Update models" button, disabled while it runs;
  - beside it "Last updated <date>", which replaces the built-in-list hint;
  - a row whose resolved model differs from its value shows both ("Default (recommended) · claude-opus-5-5");
  - the Effort choices follow the chosen Model, with the row hidden when it supports none;
  - the notice after an update, and "Couldn't update models: …" after a failed one;
  - every string in both Languages.
- [ ] API tests:
  - an update saves the list and is remembered after a restart;
  - the default row is chosen when no Model was;
  - a saved Model that's gone switches with a notice;
  - the Effort fallback applies;
  - a failed update changes nothing.

  Component tests in English and Chinese for every state above.
- [ ] Opt-in live test: on the real login, listing models returns rows with display names and supported Effort levels, and spends no turn.
- [ ] Guides: 02 (the endpoint, `modelList`), 03 (listing models), 04 (the button, last-updated line, alias label, notice, error, exact English labels).
