# 01: The Grill question formats Setting

**What to build:** The learner ticks which Question formats Grill may use (Open answer, Single choice, Multiple choice) on the Settings page. The choice is saved in `settings.json` and remembered between launches; Open answer only is the default, and at least one format stays ticked. Spec: `.scratch/grill-formats/spec.md` (The Setting, Settings page).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `grillFormats` in `settings.json`: a non-empty list of distinct formats from `open`, `single`, `multiple`. A missing or invalid value means `["open"]`, using the store's dropped-key rule.
- [ ] The Settings store has a getter for the formats, read when used. `GET /api/settings` includes it, and `PUT /api/settings` accepts it beside the other Settings. An empty list is refused with 400 "Invalid request." and changes nothing.
- [ ] Settings page: a "Grill question formats" row under "Questions per quiz" with three checkboxes.
  - The last ticked box is disabled.
  - It saves on change, disabled while saving, and a failure keeps the old value.
  - Help text: "Choice questions are checked instantly. At Apply and Grill level they're multiple choice or open answer, so guesses rarely count." When only Single choice is ticked: "With single choice only, a lucky guess can count."
  - Every string in both Languages.
- [ ] The format-per-Level rule (pure, shared): `allowedFormatsAt(formats, level)`. Single choice only at Levels 1–2 unless it is the only format ticked; at Levels 3–4 Open answer or Multiple choice, whichever is ticked. Unit tests cover every combination of ticked formats at every Level.
- [ ] API tests: default, saved and remembered after a restart, invalid refused, the Language still unsaved. Component tests in English and Chinese.
- [ ] Guides: 02 (settings.json, API), 04 (the Settings row, exact English labels).

## Comments
