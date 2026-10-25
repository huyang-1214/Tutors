# 04: Strings module, Language context and the Settings page

**What to build:** The left-bar "⚙️ Settings" button opens a Settings page with **Language: English | 中文**. Choosing one saves it and the app re-renders in that Language at once. This ticket also lays the groundwork for translating the app: a shared strings module with an English and a Chinese dictionary per area, and a Language context in the web app. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text; Settings page).

**Blocked by:** 01 (the settings API)

**Status:** ready-for-agent

- [ ] Shared strings module: one English and one Chinese dictionary per area (shell and shared components; home and Session management; Briefing; Grill; Learn; server-written text), with the Chinese typed against the English so a missing string fails the typecheck. Create every area file now, empty except for what this ticket uses, so tickets 05–08 each edit only their own area
- [ ] A function to pick the strings for a Language, usable by the web app and the server
- [ ] Shared labels in the shared area, in both Languages, used by 05–08: Level names, Verdict names, Status names, location labels ("page 3", "slide 2", sheet, "§"), reference sheet titles. Display only: the English names used in Claude prompts stay unchanged
- [ ] Web: a Language context loaded from `GET /api/settings` before the app renders, a hook to read the current strings, and a setter that saves through `PUT /api/settings` and updates the context
- [ ] `document.documentElement.lang` is `zh-CN` in Chinese and `en` in English
- [ ] Settings route `/settings`, belonging to no Mode; the left-bar Settings button enabled, opening it, active there; the Mode buttons work from it as from any page
- [ ] Settings page: heading, Language row, toggle "English" | "中文" (always in their own language, current one pressed), saves on choice, shows a failed save's problem and keeps the old choice; its own labels in both Languages
- [ ] The left bar's own labels (Mode names 学习 / 考问, dark/light mode, Settings 设置) in both Languages
- [ ] Component tests: Settings page (shows current, saves, failed save), left bar in Chinese, the router reads `/settings`; existing tests keep rendering in English

## Comments
