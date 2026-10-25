# 16: Start over (Grill)

**What to build:** "↺ Start over" (shown once Grill has progress) opens a confirmation listing what is kept and deleted; confirming cancels Grill's queued and running commands, deletes every Round, Answer, Side question, the Summary and Grill's Claude conversation transcript, and returns to the saved Briefing with every idea unseen at Warm-up, with no Claude call. Spec: `.scratch/grill-mode/spec.md` (slice 14); UI per guidance/04-UI.md (StartOverDialog), transcript rules per 02-ARCHITECTURE.md §2.6.

**Blocked by:** 06 (Answer, Verdict and feedback)

**Status:** ready-for-agent

- [x] Dialog text and buttons as the guide gives them for Grill; Cancel autofocused; Escape or outside click cancels
- [x] `startOver` aborts Grill's queued and running commands first; a cancelled call is not shown as an error
- [x] Rules reset ideas to unseen Level 1 and stage to `briefing`; Grill progress keeps nothing else; the Summary Markdown file is removed
- [x] Only that conversation's transcript files are deleted and the stored id dropped; the next call gets the fresh-conversation prefix
- [x] Documents, Directions, Key ideas and Session glossary are untouched
- [x] API-seam test: Start over mid-Round (with a grade in flight) leaves a clean Briefing and the transcript gone

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **Cancellation (SessionService)**:
    - `CommandContext` now has `signal: AbortSignal`, and every Tutor call takes `signal` (`TutorCall.signal?`), which `callStep` passes on to the runner. Every Grill handler passes `context.signal` to its Tutor calls; a new handler must too.
    - The service keeps each Session's queued and running commands with an `AbortController`. `cancel(sessionId, which?)` aborts those `which` picks (all by default): a queued one never runs, a running one's Claude call is aborted. `run` calls it itself for a command that cancels others: `commandsCancelledBy` in `service.ts` says `startOver` cancels every Grill command (by `grillCommandSchema`); shared commands (glossary edits, Briefing updates) still run. A later `learnStartOver` adds its line there.
    - **A cancelled command is never an error**: when the signal is aborted, whatever the handler throws (an `AbortError`, a `RetryWithCommandError` wrapping one, anything) is dropped. No `view.error`, no `console.error`, no rethrow, and `run` resolves with the view (HTTP 200). Busy is cleared and the view published as usual. For ticket 19: rely on this rather than on the error type.
    - `callStep` now checks `signal.throwIfAborted()` right after every `runner.run`, so a cancelled call's reply is never used or retried, even from a runner that ignores the signal.
    - The scripted runner now rejects at once with `signal.reason` when the call is aborted, as the SDK does, so a `gatedReply` no longer keeps the queue waiting after a cancel. Release the gate anyway to tidy up.
    - **For ticket 18** (Delete): call `service.cancel(sessionId)` with no filter, then `await service.whenIdle(sessionId)` before removing the folder. Cancelled queued commands are skipped and the running one stops at its next Claude call or check.
    - Through the API the "never an error" rule can't be seen for Start over, because `startOver` runs straight after and clears `view.error` anyway. It shows with Delete, where nothing runs afterwards, so ticket 18 can test it there.
    - Edge case left alone: a `startOver` sent while Grill is still `null` (only possible through the API while `start` is running) cancels the `start` and is then refused with "Grill hasn't started yet." (409). The UI never offers Start over before Grill has progress.
  - **Rules**: the new `startedOver` event returns `{ stage: "briefing", ideaProgress: [], rounds: [], sideQuestions: [] }` from any stage. This is exactly what `start` writes, minus the conversation id, and no summary. Ideas count as unseen at Level 1 because at the Briefing `ideaProgressOf` ignores recorded standings. Table tests cover every stage, and Round 1 is planned afresh afterwards.
  - **Handler** (`startOver`): there is no `setBusy`, because there's no Claude call. It deletes the transcript first, then writes the clean Grill (`writeGrill` removes `grill/summary.md`). If the write fails, Retry runs the whole Start over again, and deleting an already-deleted transcript does nothing. `session.json` is never written, so Documents, Directions, Key ideas, Briefing (with its `simplerSummary`) and glossary stay exactly as they were.
  - **Transcripts (SessionStore)**: the signature is now `createSessionStore(sessionsFolder, claudeConfigDir)`, and `app.ts` passes `folders.claudeConfigDir`. `deleteTranscript(sessionId, sdkSessionId)` removes `<id>.jsonl` and `<id>/` in `<config>/projects/<folder>`. The private `transcriptsFolder(claudeConfigDir, workingDirectory)` at the bottom of `store.ts` finds that folder: the Session folder's absolute path with every non-`[a-zA-Z0-9]` character made "-", matched case-insensitively (Claude writes a lowercase drive letter, e.g. `c--Projects-…`). It returns null when there is none. **For ticket 18**: use that helper to remove the whole folder. An id that isn't `[A-Za-z0-9_-]+` is skipped, so a tampered record can't reach outside. `rm` runs with `maxRetries: 10`, because a cancelled Claude process may still hold the file open on Windows.
  - **Fresh-conversation prefix**: `StepCall.freshContext?` is sent with the first prompt whenever the call has no `sdkSessionId`. The Tutor passes it on every step except `brief`. Its text is `freshContext(session)` in `tutor.ts`: "This conversation continues an existing session." / directionsLine / "Documents:" + `documentLine` / "Key ideas:" + ideaLines, joined with "\n", then "\n" and the step prompt.
    - A prompt starting with "/" (Simplify's `/wait-what`, later Learn's `/teach`) keeps its command first, and the context goes after it, following "\n\n". This follows ticket 11's note. I didn't skip it, because the conversation Simplify starts is resumed by every later step.
    - The retry always resumes the conversation the first attempt returned, so it never repeats the prefix.
    - `documentLine` is the guide's `- <name>: text <extractedPath>; PDF <pdfExportPath> (open it only for pages with equations, charts or images)` when a Document has both. When it has only one (TXT/MD, or PDF before conversion), the line is `- <name>: <that path>`, as the brief prompt does now. **For tickets 12/13**: the brief prompt can reuse `documentLine` once conversions exist. It is not exported yet.
  - **UI**:
    - New `web/src/components/StartOverDialog.tsx` exports `StartOverButton({view, send})`, which the Briefing, Round and Summary screens pass as the last child of `SessionTopBar`. It renders nothing unless Grill has progress, which here means past the Briefing, or a Side question asked at it (the guide leaves this open).
    - The button stays enabled while busy. My decision: cancelling Claude's work is half its purpose (story 95), so I count it among the guide's "Cancel buttons" exceptions.
    - Dialog text is the guide's, except **Kept** ends "…key ideas and glossary." without ", and everything in Learn", since Learn doesn't exist in this spec. The Learn spec should add it back.
    - "⧉ Copy as new session" is named although Copy arrives later (ticket 15).
    - Cancel is autofocused. Escape, an outside click (`.overlay` mousedown on the backdrop) or Cancel closes the dialog. "↺ Start over" sends `startOver` and closes at once.
    - `SessionPage` drops "Summary so far" mode when Grill is back at the Briefing, so Round 1 shows after Start over, not the Summary.
  - **CSS** (end of `styles.css`, for ticket 18's dialogs): `.dialog` (centred card on `.overlay`, `role=dialog` + `aria-labelledby` its `h2`), `.dialog h2`, `.dialog-actions` (right-aligned row, Cancel as `link-button`), `.danger-button` (like `primary-button` on `var(--bad)`, with a dark-mode text colour and `:disabled`).
  - **Tests**: `server/api/startOver.test.ts` covers five cases:
    - a grade in flight, cancelled with no error, leaving a clean Briefing: glossary, ideas, Directions, Briefing and files unchanged, `summary.md` gone, only that conversation's `.jsonl` and folder gone, a sibling kept;
    - queued Grill commands dropped while a queued glossary edit runs;
    - no Claude call, then the exact prefix on the next `buildRound`;
    - the prefix after `/wait-what`;
    - Start over twice.

    `rules.test.ts` adds the `startedOver` table, and `StartOverDialog.test.tsx` covers visibility, text, focus, confirm and the three ways to cancel.
  - **Merged with tickets 14, 15 and 20**:
    - `compact` passes `context.signal` to `tutor.compact`, and from there to `runner.compact`.
    - The scripted runner's `compact` is abort-aware as well.
    - `renameCompactClear.test.ts` now expects `signal` in the compact request.
    - `startOver` sits after `clearSideQuestions` in `grillCommandSchema`.
    - Screens pass `<StartOverButton>` as a child of the new `SessionTopBar({session, busy, subtitle, send})`.
  - **Not checked by running the app**: parallel implementers would collide on the dev ports, so the app wasn't started (not even `--fake-claude`). Only the tests above cover this ticket. Worth clicking through once on the integration branch, especially Start over while "Grading…" shows, and from the Summary so far.
