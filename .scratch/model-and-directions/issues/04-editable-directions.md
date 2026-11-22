# 04: Directions can be edited at any Stage

**What to build:** The learner opens "✏ Directions" in the Session top bar at any Stage, changes the text and saves; there is no confirmation. From then on, everything Claude writes in either Mode follows the new Directions: the next Lesson, a Lesson written again, Review lessons, Rounds, Hints and Side questions. Each Mode's Claude conversation is told once that they changed. Nothing already written is rewritten. Spec: `.scratch/model-and-directions/spec.md` (Directions, Session top bar, New-Session form).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] A `setDirections` shared command saves the trimmed text on the Session at any Stage, and waits behind a running Claude call as renaming does. Text over a new Directions length limit is refused with a rule error in the current Language. The new-Session form gets the same limit.
- [x] Every prompt that carries the Directions carries the current ones. The first message of each Mode's Claude conversation after a change says once: "The learner changed their Directions; follow these from now on: …".
- [x] The Briefing, Key ideas, Lessons, Quizzes, Rounds and history already written stay unchanged. The Grill Summary and the Copy prefill show the current Directions.
- [x] Session top bar:
  - the "🔒 Directions" tooltip becomes "Directions: …", without the lock;
  - a "✏ Directions" link-button by "✏ Rename" opens an editor holding the current text, and saves on Save.
- [x] The new-Session form's note reads "Name and documents lock once you start." Every new or changed string in both Languages.
- [x] API tests:
  - saved and remembered after a restart;
  - waits behind a gated call;
  - the next Lesson's and Round's prompts carry the new Directions, plus the changed line once per Mode;
  - earlier Lessons and the Briefing are unchanged;
  - over-limit text is refused.

  Component tests for the top bar editor and the form note, in English and Chinese.
- [x] Guides: 01 (Directions), 03 (the Directions-changed line), 04 (top bar, form note, exact English labels).

## Comments

- 2026-11-22: Built.
  - **Schemas** (`shared/schemas.ts`):
    - `maxDirectionsLength = 2000`, beside `maxNoteLength`. The form's textarea, the top bar's editor, `store.create` and `setDirections` all use it, measured on the trimmed text.
    - `sessionSchema` gains `directionsChangedAt?` (ISO datetime), stamped by `setDirections` only when the trimmed text differs. `grillProgressSchema` and `learnProgressSchema` gain `directionsToldAt?`: the `directionsChangedAt` that Mode's conversation knows of.
    - `sharedCommandSchema` gains `{ type: "setDirections", directions }`, placed after `renameSession`.
  - **Telling each Mode once** (`server/claude/modeSteps.ts`, `server/sessions/conversation.ts`):
    - `ConversationCall` gains `directionsToldAt?`. `directionsNews(call)` gives `directionsChangedLine(session)` (`promptLines.ts`) when the call continues a conversation (`sdkSessionId` set) whose `directionsToldAt` isn't the Session's `directionsChangedAt`; otherwise `undefined`.
    - `StepCall` gains `directionsChanged?`, which `callStep` puts before the first attempt's prompt. As with the fresh-conversation prefix, it goes after a prompt that starts with a skill command (`/wait-what`). The retry doesn't send it again. `withFreshContext` is now `withLeadingContext`.
    - Every Tutor step gets `directionsChanged` through `stepBase` (Grill and Learn), and `findSources` and `simplify` set it in `modeSteps.ts`.
    - `conversationOf(progress)` gives `{ sdkSessionId, directionsToldAt }` for a call. `conversationAfter(session, sdkSessionId)` is what's saved after any call in the conversation. It stamps `directionsToldAt` from the Session the call was made with, so a conversation begun after an edit (Learn starting later, Regenerate, Start over) is never told about it. Every `sdkSessionId: x.sdkSessionId` save in `grillCommands.ts` and `learnCommands.ts` now spreads one of these.
    - `lookUpAddedIdeas` takes the Mode's progress (a `Conversation`) where it took `sdkSessionId`, and `LookedUp.sdkSessionId` is now `LookedUp.conversation`. When there's nothing to look up, it hands the conversation back unstamped, so the call after it still says the line.
    - Compact neither sends the line nor records it, so the first call after a Compact tells the conversation.
  - **New-Session form**: `store.create` refuses Directions over the limit with a `SessionRuleError` (409) in the Language. The textarea gets `maxLength`.
  - **Strings**:
    - `home.form.lockNote` changed (en and zh). New `home.form.directionsTooLong(max)`: "Keep the Directions to 2000 characters or fewer." / "学习方向不能超过 2000 个字符。". The form and the command share it.
    - `shell.directionsTitle` lost the 🔒.
    - New `shell.editDirections` ("✏ Directions" / "✏ 学习方向"), `shell.editDirectionsTitle`, `shell.directionsHeading` (the dialog title and the textarea's label) and `shell.directionsHelp`.
  - **Top bar** (`SessionTopBar.tsx`): the new `EditDirections` comes right after `RenameTitle`. It opens a `Dialog` holding a textarea (6 rows), "Cancel" and "Save".
  - **Decisions where the spec was silent**:
    - The editor is a dialog rather than an inline input, because Directions run to several lines.
    - As with Rename, Save is disabled while Claude is busy, the editor stays open until the server takes the text, and unchanged text sends nothing. The server still queues a `setDirections` sent while a call runs.
    - Saving the same text again changes nothing and doesn't set `directionsChangedAt`, so Claude isn't told.
    - The changed line uses the same "(none given: cover the documents' main ideas)" as `directionsLine` when the Directions are cleared.
    - Guide 02 also gets the new fields and the command, since its Session and progress shapes would otherwise be out of date.
  - **Tests**: `server/api/directions.test.ts` (saved and remembered after a restart; refused over the limit in both Languages, for the form too; waits behind a gated Hint; told once per Mode, including after a restart; a conversation begun after the edit isn't told; nothing already written changes; the Summary file and Copy prefill show the current Directions). In `SessionTopBar.test.tsx`, the "✏ Directions" block and a Chinese test. `NewSessionForm.test.tsx` checks the note and `maxLength` in both Languages. `busyRule.test.tsx` now expects "✏ Directions" to stay enabled while Claude is busy, as "✏ Rename" does.
- 2026-11-22: Review fixes. `savedDirections` (`server/sessions/directions.ts`) is the one length check, used by `store.create` and `setDirections`, and `store.create` now saves the trimmed text, so sending the form's text again as typed changes nothing (tested). The refusal moved from `home.form.directionsTooLong` to `server.directionsTooLong`, same wording. `directionsChangedLine` shares `directionsLine`'s fallback. Every step after the Briefing gets `directionsChanged` from `conversationStep` (`modeSteps.ts`) instead of four sites.
