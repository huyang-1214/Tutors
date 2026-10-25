# 04: Strings module, Language context and the Settings page

**What to build:** The left-bar "⚙️ Settings" button opens a Settings page with **Language: English | 中文**. Choosing one saves it and the app re-renders in that Language at once. This ticket also lays the groundwork for translating the app: a shared strings module with an English and a Chinese dictionary per area, and a Language context in the web app. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text; Settings page).

**Blocked by:** 01 (the settings API)

**Status:** ready-for-agent

- [x] Shared strings module: one English and one Chinese dictionary per area (shell and shared components; home and Session management; Briefing; Grill; Learn; server-written text), with the Chinese typed against the English so a missing string fails the typecheck. Create every area file now, empty except for what this ticket uses, so tickets 05–08 each edit only their own area
- [x] A function to pick the strings for a Language, usable by the web app and the server
- [x] Shared labels in the shared area, in both Languages, used by 05–08: Level names, Verdict names, Status names, location labels ("page 3", "slide 2", sheet, "§"), reference sheet titles. Display only: the English names used in Claude prompts stay unchanged
- [x] Web: a Language context loaded from `GET /api/settings` before the app renders, a hook to read the current strings, and a setter that saves through `PUT /api/settings` and updates the context
- [x] `document.documentElement.lang` is `zh-CN` in Chinese and `en` in English
- [x] Settings route `/settings`, belonging to no Mode; the left-bar Settings button enabled, opening it, active there; the Mode buttons work from it as from any page
- [x] Settings page: heading, Language row, toggle "English" | "中文" (always in their own language, current one pressed), saves on choice, shows a failed save's problem and keeps the old choice; its own labels in both Languages
- [x] The left bar's own labels (Mode names 学习 / 考问, dark/light mode, Settings 设置) in both Languages
- [x] Component tests: Settings page (shows current, saves, failed save), left bar in Chinese, the router reads `/settings`; existing tests keep rendering in English

## Comments

- 2026-10-25: Built. Notes for tickets 05–08 first, then what was built.
  - **The strings module** is `codes/shared/strings/`, one file per area. Each ticket edits only its own file:

    | File | Area | Owner |
    | --- | --- | --- |
    | `labels.ts` | shared labels (below) | done here; 05–08 only read it |
    | `shell.ts` | left bar, Settings page, components both Modes share | 05 adds to it |
    | `home.ts` | home pages and Session management, Session name rules' messages | 05 |
    | `briefing.ts` | Briefing screen | 05 |
    | `grill.ts` | Grill screens | 06 |
    | `learn.ts` | Learn screens | 07 |
    | `server.ts` | busy messages, Summary file, saved pages' fixed text | 08 |
    | `index.ts` | `stringsFor`, `Strings`, `languageNames`, `languageTags` | nobody needs to edit it |

    Every area file has the same shape: `const en = { ... }`, then `const zh: XStrings = { ... }`, then `export type XStrings = typeof en` and `export const xStrings: Record<Language, XStrings> = { en, zh }`. Areas other than `shell` and `labels` are empty now.
  - **Adding a string**: add the key to `en` in your area file, then the same key to `zh`. Until `zh` has it, `npm run typecheck` fails, and an extra key in `zh` fails it too. A string with a value in it is a function with typed parameters, e.g. ``hintsLeft: (count: number) => `${count} hints left` ``; the Chinese must then be a function of the same type. Nested groups are allowed, e.g. `quiz: { check: "Check", ... }`. Keys are camelCase; prefix them by component where that helps, e.g. `roundNext`.
  - **Picking the strings**: `stringsFor(language)` from `shared/strings` returns `{ labels, shell, home, briefing, grill, learn, server }` for a Language, the same object every time.
    - `languageNames` gives each Language's name in its own language (`English`, `中文`).
    - `languageTags` gives the `lang` attribute: `en`, or `zh-CN` (ticket 08's saved pages use it too).
  - **A component** reads `const strings = useStrings().grill;` then `strings.someKey`. `useStrings` is in `web/src/language.tsx`. The current Language itself comes from `useLanguage()` (`[language, setLanguage]`), which only the Settings page should need.
  - **The server** reads `stringsFor(settings.language()).server.someKey`. Call the getter when the text is built (ticket 01's note), never once at startup. `tsx` resolves the directory import `../../shared/strings`; I checked.
  - **Shared labels** (`stringsFor(language).labels`, or `useStrings().labels`):
    - `levelNames[level]`: 热身 / 解释 / 应用 / 考问.
    - `verdictNames[verdict]`: 正确 / 部分正确 / 不太对 / 已放弃.
    - `statusNames[status]`: 已理解 / 部分理解 / 未理解 / 未考问.
    - `locationLabel(location)`: `water，第 3 页`, `deck，第 2 张幻灯片`, `budget，工作表 Totals`, `guide，§ Setup`.
    - `referenceSheetTitles[sheet.from]`: `idea` → 关键概念一览, `review` → 各部分如何联系在一起.

    The English values match exactly what the app shows today, so switching a caller over changes no English output. The English Status names are the raw words (`understood`, `partial`…), as the Summary file and Summary screen show them now.
  - **Old English exports are still there**: `verdictLabels` (`shared/levels.ts`), `locationLabel` (`shared/locations.ts`, now `locationLabelIn(englishWords)`; `labels.en.locationLabel` is that same function) and `referenceSheets[].title` (`shared/lessonProgress.ts`). Switch your display callers to `labels`, but don't delete these in 05–08: the tickets merge in parallel. A cleanup after the last merge can remove whatever has no caller left. `levelNames` in `shared/levels.ts` are the prompt names and stay as they are (`tutor.ts`).
  - **Tests in Chinese**: wrap the component in `<LanguageProvider initial="zh">…</LanguageProvider>` (from `web/src/language`). Without a provider the text is English, so existing tests need no change. The provider also takes `save` (the `PUT /api/settings` call) for tests that change the Language; others never call it. See `web/src/components/AppNavigator.test.tsx` and `web/src/screens/SettingsPage.test.tsx`.
  - **Not done here (ticket 05)**: `problemOf`'s default "The server didn't respond." is still English. The Settings page shows a failed save through `problemOf(error)`, so it will follow once 05 makes it take the strings.
  - **Built**:
    - `web/src/language.tsx`: `LanguageProvider` holds the Language in state. `setLanguage(next)` saves `{ language: next }` and then switches to the Language the server answered; a failed save throws and changes nothing. An effect sets `document.documentElement.lang` from `languageTags`.
    - `web/src/main.tsx` loads `GET /api/settings` before the first render. If the server doesn't answer, it renders in English, and the home then says it couldn't reach the server.
    - `web/src/api.ts`: `fetchSettings()` and `saveSettings(settings)`.
    - Router: `{ page: "settings"; mode: null }` at `settingsPath` (`/settings`, a trailing slash allowed). `modeButtonPath` needed no change: from Settings, a Mode button goes to that Mode's remembered Session, else its home.
    - `AppNavigator`: its labels come from `shell`. The Settings button is enabled, opens `/settings` and is active there; its old "coming later" tooltip is gone.
    - `web/src/screens/SettingsPage.tsx`: heading, the "Language" row and a `.toggle` group (`aria-pressed`, each button carrying its own `lang`).
  - **Decisions where the spec was silent**:
    - Choosing the Language already in use saves nothing.
    - The toggle is disabled while a save runs.
    - Under the row, a muted line: "The app and Claude use this language from now on. What's already written keeps its language."
    - A later successful save clears the problem shown.
    - The app title "Tutors" stays untranslated.
    - The Chinese location labels use the Chinese comma `，` between their parts.
  - **CSS**: `.settings-page`, `.settings-row`, `.settings-label` and a reusable two-option `.toggle` (`button[aria-pressed="true"]` is filled with the accent colour), added at the end of `styles.css`.
  - **Tests**:
    - `web/src/router.test.ts`: reads `/settings`; the Mode buttons from Settings.
    - `web/src/components/AppNavigator.test.tsx` (2): opens Settings and is active there, Mode buttons lead on; Chinese labels and `lang="zh-CN"`.
    - `web/src/screens/SettingsPage.test.tsx` (4): shows the current Language; saves and re-renders, both ways; choosing the current Language saves nothing; a failed save keeps the old choice.
    - `shared/strings/labels.test.ts` (2): location labels in both Languages; a few Chinese names.
    - The existing tests run unchanged, in English.
  - **Not checked in the running app**: the brief says not to start the server.
