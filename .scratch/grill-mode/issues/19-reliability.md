# 19: Reliability

**What to build:** Claude failures never lose progress or leave the learner stuck: invalid replies are retried once automatically, then shown with the message and Retry; Retry can be redirected to a different command (grade saved but Summary failed → Retry writes the Summary); step checks reject malformed replies; cancellation is never an error; a network blip keeps the page with "The server didn't respond." Spec: `.scratch/grill-mode/spec.md` (slice 17); flow per guidance/02-ARCHITECTURE.md §2.3 (Command flow), 03-CLAUDE-INTEGRATION.md §3.3, UI per 04-UI.md (ErrorBanner, useSession).

**Blocked by:** 09 (Final rounds, Finished and Summary), 16 (Start over), 18 (Delete and Restore)

**Status:** ready-for-agent

- [ ] Errors are stored on the view as the failed command and message, never thrown to the client; the error banner shows the message and "Retry" (disabled while busy), which re-sends the stored command
- [ ] Bad JSON once → still works; twice → "Claude's <step> reply was invalid twice: …" with Retry; no retry after abort
- [ ] A handler can redirect Retry (`RetryWithCommandError`); the Summary-after-grade case is covered
- [ ] Every step's hard checks from the guide are enforced and tested through the API seam
- [ ] Cancelled calls (Start over, Delete) leave no error on the view
- [ ] Network failures in the browser set a load error without replacing a loaded view; EventSource reconnects on its own
- [ ] Every command button except the guide's exceptions is disabled while busy
