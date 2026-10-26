# 04: The translation banner

**What to build:** A slim banner at the top of a Session's page in both Modes: "Parts of this Session are in English. Translate them into 中文? (14 pieces, about 6 minutes) [Translate] [Not now]". Translate sends `translateSession`, and Not now hides the banner for this visit. Spec: `.scratch/translation/spec.md` (Web).

**Blocked by:** 01 (`view.translation` and the command schema)

**Status:** ready-for-agent

- [x] Shown when `view.translation` is not null and no translation is running; hidden while busy with it
- [x] Text names the pieces' language and the target Language, the count and the minutes; strings in both Languages (shell area)
- [x] Translate sends `translateSession`; disabled while busy like other Claude buttons; Not now hides it until the Session is opened again
- [x] On the Briefing, Learn and Grill pages
- [x] Component tests in English and Chinese; the busy-rule test lists the new buttons

## Comments

- 2026-10-25: Built.
  - **`web/src/components/TranslationBanner.tsx`**:
    - `TranslationBanner({ view, send })` returns null when `view.translation` is null, after "Not now", or while `view.busy.command.type === "translateSession"`. Otherwise it is a `<section aria-label="Translation">` (中文: "翻译") with the offer text, "Translate" (`primary-button`, disabled while `view.busy !== null`) sending `{ type: "translateSession" }`, and "Not now" (`link-button`, sends no command, so it stays usable while busy, like the other no-command buttons in the busy rule).
    - The pieces' language is the other one of the two; the target is `useLanguage()`'s current one.
    - `TranslationVisit` is a context provider holding "Not now" for one visit. `SessionPage` and `LearnPage` wrap their screens in it (it adds no DOM), so a "Not now" on the Briefing still holds on the Round, the Summary or a Lesson. Without a provider, as in most component tests, each banner keeps its own.
  - **Where it shows**: right under `SessionTopBar` in `BriefingScreen` (both Modes), `RoundScreen`, `SummaryScreen` and `LearnScreen`, as a full-width strip (`.translation-banner` in `styles.css`, `flex: none` so the Round and Learn screens' 100vh column layouts keep working). Not on the starting states (loading, reading the documents), which have no `view.translation` worth offering yet.
  - **Strings** (`shared/strings/shell.ts`, `shell.translation`): `label`, `languages` (en dictionary: "English" / "中文", as in the spec's example; zh dictionary: "英文" / "中文"), `offer(from, to, pieces, minutes)` with "1 piece" / "1 minute" in the singular, `translate`, `notNow` ("以后再说"). Chinese: "本会话有部分内容是英文。要把它们翻译成中文吗？（14 项，约 6 分钟）".
  - **Tests**: `web/src/components/TranslationBanner.test.tsx` (7): the text with count and minutes, the singular, hidden with no offer, Translate sends the command, hidden while translating and Translate disabled (Not now enabled) while other work runs, Not now holding across a page's screens and coming back on the next visit; in Chinese, the text, Translate and Not now. `busyRule.test.tsx`: the fixture view carries an offer, and every screen lists "Not now" as enabled and "Translate" as disabled.
  - `guidance/04-UI.md` §4.4 gains the TranslationBanner.
  - **Decisions where the spec was silent**:
    - "This visit" is one mount of the Session page: switching Mode (Grill ↔ Learn) or leaving and coming back opens the Session again and shows the banner again. It matches the server, which re-reads the offer and re-renders files on each new events stream.
    - The banner sits above the ErrorBanner, outside the screens' columns, so it doesn't push a Round's Questions or a Lesson down inside the centre column.
    - While Claude does other work the banner stays, with Translate disabled.
  - **For 03**: the banner only sends the command; the progress shows wherever the screens already show `view.busy.message` (while translating, the banner is hidden). Its failure arrives as `view.error`, which the ErrorBanner shows with Retry on whichever page `isErrorOf` allows; `modeOfCommand` calls it "shared", so both Modes' pages show it. When the run ends with pieces still missing, the next view's `translation` brings the banner back (unless "Not now" was pressed on this visit).
