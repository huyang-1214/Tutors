# 5. Build plan, tests and gotchas

Build in **vertical slices**: each slice goes through schema → rules → store → Tutor → command → API → UI → test, and is demoable on its own. Run `npm run lint && npm run typecheck` and the tests after each slice.

## 5.1 Slices (in order)

| # | Slice | Done when |
|---|---|---|
| 0 | **Spike** (optional but cheap): one script calling `query()` with the §3.2 options on a small PDF | `apiKeySource` is `none`; `grilling` listed in `system/init`; `outputFormat` returns schema-valid JSON; `resume` works from a new process |
| 1 | **Scaffold**: `codes/` package, tsconfig, ESLint, Prettier, Vite (root `web/`, proxy `/api` → 4317), Hono server on 127.0.0.1:4317, `start.bat`, `shared/schemas.ts` skeleton, `toClaudeJsonSchema`, ClaudeRunner seam with sdk + scripted adapters, `dev:fake` | `npm start` opens a page; `npm test` runs |
| 2 | **New session → Briefing** (Grill): name rules, DropZone, PDF/TXT/MD ingest (no conversion yet), SessionStore create/read/write (atomic, zod, path checks), SessionService queue + SSE, `start` → `brief`, BriefingScreen read-only | Dropping a PDF shows a Briefing with 5–12 ideas |
| 3 | **Edit Briefing → Round 1**: `updateBriefing`, added ideas → `findSources` + "not in documents" stop, `acceptBriefing` → `planNextRound` → `buildRound` | Round 1 has ≤5 Warm-up questions, no sources/levels in the text |
| 4 | **Answer → Verdict + feedback**: `grade`, `applyGrillEvent(answerGraded)`, Feedback with quote + SourceViewer | Statuses and levels move per the rules; quote opens the right page |
| 5 | **Hint and I don't know** | ≤3 hints, hinted correct → partial; give up → missed, level −1, explanation shown |
| 6 | **Next round** with follow-ups from new angles ("Asked before…" lines) | Missed → partial → unseen order; levels carried |
| 7 | **Final round + Finished + Summary**: final slot grouping, pass/fail, automatic `writeSummary`, `summary.md`, SummaryScreen, "📝 Summary so far" | Finish only after all understood **and** final round(s) passed |
| 8 | **Ask Claude + glossary**: side questions (hint when about an open Question), `newGlossaryTerms` merge, `GLOSSARY.md`, glossary edit/delete | Side answers never give away an open Question |
| 9 | **Say that again, simpler** (`/wait-what`) on Briefing, feedback, side answers | Never offered on an open Question |
| 10 | **Conversion cache + text converters** (DOCX, HTML, XLSX, CSV), browser hashing + `documents/check` | Same content under two names converts once |
| 11 | **PPTX + Office PDF export** (`export-pdf.ps1`), missing-Office message | PDF page N = slide N; originals untouched |
| 12 | **Home lists + resume**, damaged folders | Restarting the app resumes where you left off |
| 13 | **Model and Effort Settings + dark mode**: the Settings page's Model and Effort rows from the Model list (built in, or fetched by **Update models**) | A change applies to every Session from its next call |
| 14 | **Start over (Grill)** | Grill reset to Briefing, transcript deleted, Learn untouched |
| 15 | **Copy as new session** | Prefill, keep/drop Documents, fresh progress |
| 16 | **Delete + Restore** (also from another folder) | Keep-folder delete is restorable with progress; delete-folder removes transcripts |
| 17 | **Reliability**: one retry on invalid JSON, step checks, location normalisation, Retry banner, `RetryWithCommandError`, cancellation on Start over/Delete, port-in-use message | Bad JSON once → still works; twice → error with Retry |
| 18 | **Learn: Start with Learn + shared Briefing** (`learnStart`, second Mode reuses the Briefing with no call, fresh-conversation context, `/teach ` prefix) | Either Mode can start first; ideas lock once a Mode passes its Briefing |
| 19 | **First Lesson** (lesson JSON, safe renderer, saved HTML + `lesson.css`, `learn/` file route with CSP) | Lesson renders in-page and as a standalone page; maths shows |
| 20 | **Quiz** (shuffle, instant check, Redo, lesson done) | No Claude call on Check |
| 21 | **Next-lesson pick + open any idea**, Grill's "📘 Learn this", "🔥 Grill me on this" | Pick follows Grill statuses |
| 22 | **Ask Claude in Learn**, Simplify there | |
| 23 | **Reference sheets** (key ideas; how it all fits) | Built from `referenceEntries` |
| 24 | **Review lessons → Learn finished** | Groups ≤6, checks enforced |
| 25 | **Learn Start over / Delete / Restore** | `learn/` folder removed on Start over |
| 26 | **Notes for Claude, Add to this lesson, Regenerate lesson** | Notes appear in later prompts; rewritten sections marked |
| 27 | **Rename, Compact, Clear Ask Claude answers** | |
| 28 | **Sessions folders** (settings.json, bar, Browse, busy refusal, `SESSIONS_DIR` lock) | Switch shows only that folder's Sessions; survives restart |

## 5.2 Tests (agree these seams; test only through them)

1. **Main seam: the HTTP API in-process** with a scripted ClaudeRunner, the fake Office exporter and temp folders (sessions, transcripts, cache, settings). A `testApp` helper gives `app.request(...)`, `runner.requests`, `requestsFor(step)`, `service.whenIdle(id)`, `restart()` (new app on the same folders), and `defaultReplies` per step that a test can override. Most behaviour tests live here: full Grill from briefing to finish, give-up path, hints cap, start over mid-round, two concurrent answers serialised, copy, delete/restore, Learn flows, notes, folders.
2. **Pure rules, table-driven**: `applyGrillEvent` / `planNextRound`; `applyLearnEvent` / `shuffleQuiz` / `planReviewLessons`.
3. **Ingest** with the fake exporter on fixture files: cache hit across names, re-convert on change or version bump, duplicate rejection, originals unchanged by hash.
4. **lessonMarkup**: escaping, `$5 and $10`, display maths, glossary tooltips never inside tags.
5. A few **jsdom component tests**: form name errors, dialogs, Quiz, EditableMathText, NotesForClaude.
6. **Live tests** (`npm run test:live`, opt-in, 300 s timeout): real SDK on a tiny PDF; real Office export.

Expected values come from the spec or literals, never recomputed the way the code does.

## 5.3 Gotchas (learned the hard way)

- `z.toJSONSchema` adds `$schema`; **delete it** or the SDK rejects the schema.
- `teach` / `wait-what` can't go in `skills`; send `/teach ` / `/wait-what` as the start of the prompt.
- List skills by **bare name**; plugin copies like `anthropic-skills:grilling` also exist.
- Transcripts live in `~/.claude/projects/<cwd with non-alphanumerics → "-">/`; **never move a Session folder**, and restore-from-elsewhere must drop the old `sdkSessionId`.
- PPTX: `trimValues: false` or words glue together. Turndown: disable escaping or Markdown fills with `\.` and `\(`.
- PowerPoint is single-instance: don't `Quit()` if the user had decks open. Unhide hidden slides in memory so pages = slides.
- Claude cites `docs/extracted/x.pptx.md`; normalise to `x.pptx`.
- Claude puts sources/level names in question text and asks two things at once unless told not to (§3.4 lines).
- Quiz choices of unequal length give answers away: check word counts and shuffle choices yourself.
- Lesson text is model output: render through an escape-first allow-list renderer and serve saved pages with a no-script CSP.
- A Summary failure after a grade must not lose the grade: save progress first, then Retry = `writeSummary`.
- Show progress messages: every Claude step takes 8–70 s.
- Bind to 127.0.0.1; print a helpful message on `EADDRINUSE`.

## 5.4 Definition of done

- [ ] `start.bat` opens the app; no API key needed.
- [ ] Dropping a PDF and a DOCX with Directions gives an editable Briefing.
- [ ] Rounds have ≤5 questions, no answers shown; Round 1 is Warm-up and readable by a newcomer; no idea is understood from Warm-up/Explain alone.
- [ ] Wrong answers get an explanation, an exact quote with the right file and page/slide, and a *new* follow-up next round.
- [ ] Hint, I don't know, Ask Claude, Say that again simpler all work.
- [ ] Grill finishes only after every idea is understood and the Final round is passed; `summary.md` has Directions, statuses + takeaways, corrections with quotes, glossary, history.
- [ ] Learn writes cited, cold-reader lessons with fair quizzes; Review lessons finish Learn; reference sheets open offline.
- [ ] Both Modes share one Briefing and folder but separate conversations; Learn never changes Grill statuses.
- [ ] Close and reopen: everything resumes.
- [ ] Model and Effort Settings with Update models, dark mode, Copy, Start over, Delete/Restore, Rename, Notes, Sessions folders work.
