# 01: The Grill question formats Setting

**What to build:** The learner ticks which Question formats Grill may use (Open answer, Single choice, Multiple choice) on the Settings page. The choice is saved in `settings.json` and remembered between launches; Open answer only is the default, and at least one format stays ticked. Spec: `.scratch/grill-formats/spec.md` (The Setting, Settings page).

**Blocked by:** none

**Status:** ready-for-agent

- [x] `grillFormats` in `settings.json`: a non-empty list of distinct formats from `open`, `single`, `multiple`. A missing or invalid value means `["open"]`, using the store's dropped-key rule.
- [x] The Settings store has a getter for the formats, read when used. `GET /api/settings` includes it, and `PUT /api/settings` accepts it beside the other Settings. An empty list is refused with 400 "Invalid request." and changes nothing.
- [x] Settings page: a "Grill question formats" row under "Questions per quiz" with three checkboxes.
  - The last ticked box is disabled.
  - It saves on change, disabled while saving, and a failure keeps the old value.
  - Help text: "Choice questions are checked instantly. At Apply and Grill level they're multiple choice or open answer, so guesses rarely count." When only Single choice is ticked: "With single choice only, a lucky guess can count."
  - Every string in both Languages.
- [x] The format-per-Level rule (pure, shared): `allowedFormatsAt(formats, level)`. Single choice only at Levels 1–2 unless it is the only format ticked; at Levels 3–4 Open answer or Multiple choice, whichever is ticked. Unit tests cover every combination of ticked formats at every Level.
- [x] API tests: default, saved and remembered after a restart, invalid refused, the Language still unsaved. Component tests in English and Chinese.
- [x] Guides: 02 (settings.json, API), 04 (the Settings row, exact English labels).

## Comments

- 2026-10-26: Built.
  - **Schemas** (`shared/schemas.ts`, beside `verdictSchema`, before `questionSchema`):
    - `questionFormatSchema = z.enum(["open", "single", "multiple"])`, `type QuestionFormat`. Ticket 02 uses this one for the Question's `format`; don't define it again.
    - `grillFormatsSchema`: an array of `questionFormatSchema`, min 1, each format once. `defaultGrillFormats: readonly QuestionFormat[] = ["open"]`.
    - `settingsSchema` gains `grillFormats` (so `Settings` and `SettingsChange` have it), and `settingsFileSchema` gains `grillFormats?`. A bad saved value is dropped alone by the store's existing rule, so the default stands in and every other key is kept.
  - **Store** (`server/settings/settingsStore.ts`): `grillFormats(): QuestionFormat[]` gives the saved formats or `["open"]`, a fresh copy each call. Read it as each Round is built, never keep it. Ticket 03 passes `settings.grillFormats` (the getter) to `createGrillTutor` the way `settings.quizLength` goes to `createLearnTutor` in `server/app.ts`.
  - **Routes** (`server/api/settingsRoutes.ts`): GET answers `{ language, quizLength, grillFormats }`. PUT writes every saved Setting in the change (`quizLength`, `grillFormats`) in one `save`, then sets the Language. Anything invalid is 400 and changes nothing.
  - **The rule** (`shared/questionFormats.ts`): `allowedFormatsAt(formats: readonly QuestionFormat[], level: Level): QuestionFormat[]`. It always answers in the Setting's order (open, single, multiple), whatever order the input has, and never answers an empty list for a non-empty input. A Final-round Question is Level 4, so pass `4`.
  - **Strings**: `shell.grillFormatsRow`, `shell.grillFormatsHelp`, `shell.grillFormatsSingleOnlyHelp`, and `labels.questionFormatNames: Record<QuestionFormat, string>` ("Open answer" / "Single choice" / "Multiple choice"; 开放回答 / 单选 / 多选). Use `labels.questionFormatNames` wherever a format is named on screen.
  - **Settings page** (`web/src/screens/SettingsPage.tsx`): a `role="group"` labelled "Grill question formats" with a checkbox per format. A tick sends `{ grillFormats }` in the Setting's order.
  - **Decisions where the spec was silent**:
    - The single-choice warning replaces the help text instead of following it. The help says Apply and Grill level are multiple choice or open answer, which isn't true when only Single choice is ticked.
    - The saved list keeps the order it was sent in. The page always sends the Setting's order, and `allowedFormatsAt` puts its answer in that order anyway.
    - A list naming one format twice is refused (400) and, in settings.json, dropped as unusable.
  - **Tests**: `shared/questionFormats.test.ts` (all 7 combinations × 4 Levels, plus order), the "Grill question formats Setting" block in `server/api/settings.test.ts`, and the "Grill question formats row" block in `web/src/screens/SettingsPage.test.tsx`. Every existing full-Settings expectation gains `grillFormats: ["open"]`.
