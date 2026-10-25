# 05: The app's own text in Chinese: shared components, home and Briefing

**What to build:** With 中文 selected, the home pages, Session management and the Briefing are in Chinese, along with the components that both Modes share and the Session name rules' messages. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text).

**Blocked by:** 04 (strings module and Language context)

**Status:** ready-for-agent

- [x] Shared components: SessionTopBar (and the Mode switch), SideQuestions / Ask Claude, SimplerText, ErrorBanner, StartOverDialog, SourceViewer and source links, GlossaryList, MathText-adjacent labels, the centred loading and error states
- [x] Home and Session management: both home heroes, NewSessionForm (including drop zone, file states, placeholders, the live name-rule messages), HomeLists (chips, Continue, Recent sessions, picker), RestoreSessionDialog, delete dialog, the Sessions-folder bar
- [x] Briefing screen in both Modes, including the locked view and the "not in documents" flag
- [x] The web components that show Level / Verdict / Status names and locations use the shared labels from ticket 04
- [x] Session name rules' messages in both Languages (the shared rules take the strings)
- [x] The web app's "The server didn't respond." in both Languages
- [x] No user-facing English left inline in the components this ticket covers
- [x] Component tests: a handful of representative Chinese labels on each covered screen; existing English tests unchanged

## Comments

- 2026-10-25: Built. Notes for later work first, then what was built.
  - **Not done here (server files, ticket 08's)**: the server still calls the name rules without strings, so a name the server refuses (a race the form didn't catch) comes back in English, as does `sharedCommands.ts`'s "Give the Session a name." on rename. To finish it, pass `stringsFor(settings.language()).home.nameRules` as the last argument at the `sessionNameProblem` / `sessionNameFormatProblem` calls in `server/sessions/store.ts`, and use `.empty` in `sharedCommands.ts`. Tests asserting the English messages keep passing, since English is the default.
  - **`problemOf(error, unreachable)`** (`web/src/api.ts`): the second argument is now required, so no caller can fall back to English. Pass `useStrings().shell.serverNoAnswer` ("服务器没有响应。"), or `home.unreachable` ("连接不上服务器。") as Delete and Restore do. `SettingsPage.tsx` (04's) now passes it too. "Request failed (500)." for an error without a body stays English, like the server's other errors.
  - **Errors kept as the error, not the message**: `useSession`, the copy prefill on `HomePage` and the source viewer's text keep the caught error in state and turn it into a message while rendering, so the "didn't respond" text follows the Language. `LiveSession.loadError` is unchanged for callers.
  - **Session name rules** (`shared/sessionName.ts`): `sessionNameFormatProblem(name, messages?)` and `sessionNameProblem(name, takenNames, messages?)` take `HomeStrings["nameRules"]` (`NameRuleStrings`, exported from `shared/strings/home.ts`); English when left out. Chinese names were already allowed (`\p{L}`); a unit test now shows it.
  - **Where the strings are**:
    - `shell.ts`: shared words (`cancel`, `save`, `close`, `retry`, `loading`, `modeNames`, `model`, `serverNoAnswer`), the Session top bar, the centred states (`backToHome`, `readingFailed`, `readingDocuments`, `readingTakes`), `sideQuestions.*`, `sayItSimpler`, `startOver.*`, `source.*`, `glossary.*`, `levelBarTitle`, `clickToEdit`.
    - `home.ts`: `nameRules.*`, the heroes, `form.*` (new-Session form and drop zone), `lists.*`, `restore.*`, `delete.*`, `folderBar.*`, `unreachable`.
    - `briefing.ts`: the Briefing screen.
  - **Wording** matches 06 and 07 where they overlap: 会话, 学习方向 (Directions), 关键概念, 术语表, 导读 (Briefing), 课, 测验, 参考表, "⧉ 复制为新会话", 正在阅读文档… / （通常需要 20–30 秒）. Also: 会话文件夹 (Sessions folder), 重新开始 (Start over), 问 Claude (Ask Claude), 说得再简单点 (Say that again, simpler), 压缩 (Compact), 出处 (source), 第 N 级 (Level N). The Documents' names on the Briefing are joined with 、 in Chinese.
  - **Decisions where the spec was silent**:
    - Model names (Opus 5.5…), the folder placeholders (`D:\Study\Sessions`) and the document type list (PDF, DOCX…) stay as they are in both Languages; the Chinese "only … supported" message joins the types with 、.
    - The unsupported-type message the drop zone shows is now its own string; `unsupportedTypeProblem` in `shared/fileTypes.ts` stays for the server.
    - Problems stored when files are dropped (empty, unreadable, same content as another) are written in the Language at the time; the form unmounts when Settings opens, so a switch never leaves them behind.
    - The Learn-only buttons under answers ("📘 Add to this lesson", "📌 Add as note") are rendered by `LearnScreen.tsx` and were translated by 07; nothing for them here.
  - **Old English exports** (`verdictLabels`, `levelNames` in `shared/levels.ts`, `locationLabel` in `shared/locations.ts`, `unsupportedTypeProblem`) are untouched; no web file of this ticket uses them any more.
  - **Tests** (all new ones render inside `<LanguageProvider initial="zh">`; the English tests are unchanged):
    - `shared/sessionName.test.ts` (9): Chinese names allowed and suggested; every rule's Chinese message; English by default.
    - `NewSessionForm.test.tsx`: labels, drop zone, same-content and unsupported files, the live taken-name message.
    - `HomeLists.test.tsx` (2): rows, chips, progress, Continue, picker; the Delete and Restore dialogs.
    - `HomePage.test.tsx` (3): hero, subtitle, folder bar, lists; "服务器没有响应。" on a prefill that got no answer; the home that couldn't load.
    - `BriefingScreen.test.tsx` (2): the editable Grill Briefing with its top bar, error banner, source labels, "not in documents" flag, glossary and Start over dialog; the locked Learn Briefing.
    - `SideQuestions.test.tsx`, `SourceViewer.test.tsx`, `GlossaryList.test.tsx`, `SessionTopBar.test.tsx` (top bar, rename form, Level / Verdict labels).
    - `screens/SessionPage.test.tsx` (3, new file): the centred states in Chinese: no answer, reading the documents, Claude couldn't read them.
  - **Not checked in the running app**: the brief says not to start the server.
