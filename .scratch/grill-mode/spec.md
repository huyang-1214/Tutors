# Spec: Learn & Grill — Grill mode and Session management

**Status:** ready-for-agent

Source of truth: the rebuild guide in `guidance/` (01-PRODUCT, 02-ARCHITECTURE, 03-CLAUDE-INTEGRATION, 04-UI, 05-BUILD-PLAN). This spec scopes and sequences it; where the guide gives exact labels, prompts, instruction files, limits or messages, copy them exactly. Vocabulary follows `GLOSSARY.md`; decisions follow `docs/adr/`. Deviations from the guide agreed in grilling are listed under Implementation Decisions and win over the guide.

## Problem Statement

I want to fully understand the documents I study (specs, decks, papers, spreadsheets), not just skim them. Reading alone gives me the feeling of understanding without the substance, and asking a chatbot gives me answers instead of making me produce them. I want a tool on my own laptop that reads my documents, works out the key ideas for what I care about, and then questions me, round after round, until I can actually explain and apply each idea, showing me exactly where in the documents I went wrong. It must run on my Claude Code subscription (no API key), keep everything on my machine, and let me stop and come back at any time.

## Solution

A local web app, Learn & Grill, built Grill-first. I drop documents into a form, give the Session a name and Directions, and start. The app copies and converts the Documents (reusing earlier conversions), and Claude writes a Briefing: a plain-language summary, 5–12 Key ideas and a starting Session glossary. I edit the Key ideas, then start Grill. Grill asks Rounds of up to five open Questions, starting at Warm-up and climbing Levels per Key idea as I answer correctly; a Key idea only counts as understood when I answer it correctly, unhinted, at Apply level or above. Wrong or partial Answers get a plain explanation and an exact quote with its location, which opens the source in a viewer; the next Round follows up from a new angle. I can ask for Hints, give up, ask Side questions, and ask for anything to be said more simply. Once every Key idea is understood, Final rounds connect ideas at Grill level; passing them finishes Grill and writes a Summary. Sessions persist on disk, resume after restarts, and can be renamed, copied, started over, deleted, restored and organised across several Sessions folders.

Learn mode is a later spec; this spec delivers a complete, everyday-usable Grill app with every Learn entry point hidden.

## User Stories

### Getting started

1. As a learner, I want to start the app by double-clicking one file, so that I don't need a terminal to study.
2. As a learner, I want the app to open in my browser automatically on start, so that I can begin straight away.
3. As a learner, I want the app to use my Claude Code login, so that I need no API key or separate billing.
4. As a learner, I want the app to bind only to my own machine, so that nobody else on my network can reach my documents.
5. As a learner, I want a clear message when the app's port is already in use, so that I know another copy is running rather than seeing a crash.
6. As a learner, I want the Grill home page to say "Couldn't reach the Learn & Grill server. Is it running?" when the server is down, so that I know what to fix.

### Creating a Session

7. As a learner, I want to drop several Documents onto a drop box (or click to browse), so that adding files is quick.
8. As a learner, I want PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files accepted, so that I can study whatever I've been given.
9. As a learner, I want unsupported files listed with the problem, so that I know why a file was left out.
10. As a learner, I want a file dropped outside the drop box to be ignored rather than opened by the browser, so that I don't lose the page.
11. As a learner, I want each dropped file checked before Start ("✓ already converted", "will be converted", or a problem such as Office missing), so that I know what Start will do and how long it may take.
12. As a learner, I want two files with the same content detected and the duplicate left out with a message, so that the Session isn't padded with copies.
13. As a learner, I want to remove a file from the form before Start, so that I can fix a wrong drop.
14. As a learner, I want a Session name suggested from today's date and the first file name, so that I don't have to think of one.
15. As a learner, I want the name checked live against the rules (required, ≤60 characters, allowed characters, no leading space, no trailing space or dot, no Windows reserved names, unique case-insensitively including removed Sessions), so that I find problems before Start.
16. As a learner, I want the form to show the folder the Session will live in, so that I know where my data goes.
17. As a learner, I want to write Directions (what to focus on, why, how deep), so that the Briefing and Questions fit my purpose.
18. As a learner, I want to pick the model (Opus 5.5 by default, or Sonnet 5.5) when creating a Session, so that I can trade depth for speed.
19. As a learner, I want Start disabled while files are being checked or anything is invalid, so that I can't start a broken Session.
20. As a learner, I want to be told that name, Documents and Directions lock once I start, so that I'm not surprised later.
21. As a learner, I want progress messages while the Session is created ("Saving your documents…", "Converting 2 new files, reusing 1…"), so that I know it's working.
22. As a learner, I want the server to re-check the name and files, so that a stale form can't create an invalid Session.
23. As a learner, I want my original files never modified or even opened by Office, so that studying can't damage my documents.

### Document conversion

24. As a learner, I want DOCX, PPTX, XLSX, CSV and HTML converted to text with labelled locations (pages, slides, sheets, headings), so that Claude can cite exactly where an answer is.
25. As a learner, I want Word and PowerPoint Documents also exported to PDF through my installed Office, so that equations, charts and images aren't lost.
26. As a learner, I want PowerPoint's PDF page N to be slide N even when slides are hidden, so that slide citations open the right page.
27. As a learner, I want PowerPoint left alone if I already had decks open, so that converting doesn't close my work.
28. As a learner, I want speaker notes included in a deck's text, so that Claude can draw on them.
29. As a learner, I want a Document I've converted before (in any Session, under any name) reused from the cache, so that I don't wait for the same conversion twice.
30. As a learner, I want conversions redone when the converter improves, so that I benefit from fixes.
31. As a learner, I want a clear message when Office is not installed and I drop a Word or PowerPoint file, so that I know why it can't be used.
32. As a learner, I want a whole batch rejected before anything is written if one file is a duplicate, empty or unsupported, so that I never get a half-created Session.

### Briefing

33. As a learner, I want a "Reading documents…" state with an expected wait while the Briefing is written, so that I don't think it froze.
34. As a learner, I want a Briefing with a plain summary, 5–12 Key ideas (most important first for my Directions) and a starting Session glossary, so that I know what I'm about to be questioned on.
35. As a learner, I want to say the Briefing summary again, simpler, so that I can follow it as a newcomer.
36. As a learner, I want to reword, delete and add Key ideas, so that Grill covers what matters to me.
37. As a learner, I want at least one Key idea always kept, so that Grill has something to test.
38. As a learner, I want Key ideas I add looked up in the Documents when I start, so that Grill only questions me on what the Documents support.
39. As a learner, I want an added Key idea the Documents don't cover flagged "not in documents" and Grill held at the Briefing, so that I can keep it (Start again) or remove it.
40. As a learner, I want each Key idea's source locations shown, so that I can see where it comes from.
41. As a learner, I want my Briefing edits saved as I go, so that leaving the page loses nothing.
42. As a learner, I want Key ideas locked once Grill moves past its Briefing, so that progress stays consistent with the ideas it was earned on.
43. As a learner, I want a clear error with Retry if Claude couldn't read the Documents, so that I can try again without recreating the Session.

### Rounds and Questions

44. As a learner, I want Round 1 to be all Warm-up, readable by a newcomer, so that I start with confidence.
45. As a learner, I want each Round to hold at most five Questions, one Key idea per Question, so that a Round is a manageable sitting.
46. As a learner, I want Questions to ask one thing, with no source location, page number or Level name in the text, so that I answer from memory.
47. As a learner, I want Questions without any suggested answer, so that I have to produce the answer myself.
48. As a learner, I want each Question to show its Level and which Key idea it tests, so that I know what's being asked of me.
49. As a learner, I want missed Key ideas asked first, then partial, then unseen (Briefing order within each), so that my weak spots get attention.
50. As a learner, I want each Key idea's Level to rise after a correct Answer, stay after a partial one and drop after a wrong one or Give up, so that difficulty follows my understanding.
51. As a learner, I want a Key idea to count as understood only after a correct, unhinted Answer at Apply level or above, so that quick recall isn't mistaken for mastery.
52. As a learner, I want understood Key ideas to stop appearing in normal Rounds, so that time goes where I'm weak.
53. As a learner, I want each Answer graded as soon as I submit it, so that I get feedback while it's fresh.
54. As a learner, I want my Answer judged on meaning, not wording, so that correct answers in my own words count.
55. As a learner, I want feedback on anything short of correct to explain what was missing and quote the shortest passage that settles it, with its location, so that I learn exactly what I got wrong.
56. As a learner, I want to click a quote's location to open the source viewer at that page, slide, sheet or heading, so that I can read the context.
57. As a learner, I want to have feedback said again, simpler, so that I understand the correction.
58. As a learner, I want up to three Hints per Question, each more detailed, that never point at a page, so that I can get unstuck without being handed the answer.
59. As a learner, I want a hinted correct Answer to count only as partial, and to be told so, so that the Status stays honest.
60. As a learner, I want to say "I don't know" and get a kind, full explanation with its quote, counted as wrong, so that giving up still teaches me.
61. As a learner, I want follow-ups on a Key idea to come in the next Round from a new angle, never the same Question reworded, so that I meet the idea differently.
62. As a learner, I want "Next round →" once every Question in the Round is closed, so that I control the pace.
63. As a learner, I want a side panel listing every Key idea with its Status icon and Level bar and an understood count, so that I see my progress at a glance.
64. As a learner, I want the side panel to collapse, so that I can focus on the Questions.
65. As a learner, I want maths in Questions, feedback, glossary and answers rendered properly, so that formulas are readable.
66. As a learner, I want terms from the Session glossary to show their definition on hover the first time they appear, so that jargon never blocks me.

### Final rounds and Finishing

67. As a learner, I want the Final round to start only when every Key idea is understood, so that it tests a complete picture.
68. As a learner, I want each Final round Question at Grill level connecting two or three Key ideas, spread evenly, so that I show how the ideas fit together.
69. As a learner, I want several Final rounds in a row when there are many Key ideas, so that every idea gets connected.
70. As a learner, I want a Final round passed only when every Answer is correct and unhinted, so that Finished means something.
71. As a learner, I want ideas I fail in a Final round to drop back to partial at Apply and Grill to return to normal Rounds, so that I repair them before trying again.
72. As a learner, I want Grill Finished once every idea is understood and the Final rounds are passed, with the Summary written automatically, so that I have a record without asking.
73. As a learner, I want a "🎉 Finished" screen with options for a new Session, a Copy, or going home, so that I know I'm done and what's next.

### Summary

74. As a learner, I want "📝 Summary so far" at any time after the Briefing, so that I can see where I stand mid-way and carry on.
75. As a learner, I want the Summary to show my Directions, an overview, each Key idea's Status, Level and takeaway, mistakes with corrections and quotes, the glossary, the full Question and Answer history and my Side questions, so that it's a complete study record.
76. As a learner, I want the Summary also saved as a Markdown file in the Session folder, so that I can keep or share it outside the app.
77. As a learner, I want a failed Summary after a grade to keep the grade and offer Retry for the Summary only, so that I never lose progress to a Summary error.

### Side questions and Simplify

78. As a learner, I want to ask Claude about the Documents at any time without changing my progress, so that I can clear up confusion.
79. As a learner, I want a Side question that would give away an open Question answered with a Hint instead, marked as a Hint, so that I can't accidentally cheat.
80. As a learner, I want Side question answers to give their location, so that I can check them.
81. As a learner, I want Enter to send and Shift+Enter to add a line, so that asking is quick.
82. As a learner, I want Side question answers newest first, each simplifiable, so that the latest is easy to find and understand.
83. As a learner, I want to clear the Side question list, so that the panel stays tidy.
84. As a learner, I want Simplify never offered on an open Question, so that it can't be used to fish for the answer.

### Session glossary

85. As a learner, I want new jargon Claude uses added to the Session glossary with a plain definition and location, so that my glossary grows as I study.
86. As a learner, I want to edit or delete glossary terms, so that the glossary says what I find useful.
87. As a learner, I want the Session glossary saved as a file in the Session folder, so that "Say that again, simpler" uses my vocabulary.

### Session management

88. As a learner, I want the Grill home to list "▶ Continue" items for Sessions in progress and "Recent sessions" with date, stage chip and progress, so that I can pick up where I left off.
89. As a learner, I want damaged Session folders listed with their problem instead of breaking the home page, so that one bad folder doesn't hide the rest.
90. As a learner, I want closing and reopening the app to resume every Session exactly where I left it, including Claude's memory of the conversation, so that I can stop at any time.
91. As a learner, I want to rename a Session's shown title without changing its folder, so that names can improve without breaking resume.
92. As a learner, I want to switch the model from any page, taking effect from the next Claude call, so that I can change speed or depth mid-Session.
93. As a learner, I want a dark mode toggle that is remembered, so that I can study comfortably at night.
94. As a learner, I want to Start over Grill (after a confirmation that lists what is kept and what is deleted), so that I can redo it from the Briefing without a new Claude call.
95. As a learner, I want Start over to cancel any Claude work in progress for Grill, so that old results don't land after the reset.
96. As a learner, I want to Copy a Session into a new one with its Directions, model and Documents prefilled (each kept or dropped, more addable) and fresh progress, so that I can study the same material again or a variant.
97. As a learner, I want the Copy name suggested as "<original> copy", "<original> copy (2)"…, so that copies are easy to tell apart.
98. As a learner, I want Delete to ask whether to also delete the folder, defaulting to keeping it (restorable), so that I don't lose work by accident.
99. As a learner, I want deleting the folder to also remove Claude's conversation files for it, and never my originals or the conversion cache, so that deletion is clean but safe.
100. As a learner, I want Delete to cancel any running Claude call for that Session first, so that nothing writes into a removed Session.
101. As a learner, I want to Restore a removed Session with all its progress, so that a mistaken delete is recoverable.
102. As a learner, I want to restore a Session folder from elsewhere (e.g. a backup), validated and copied in, continuing in a fresh Claude conversation, so that I can bring old work back.
103. As a learner, I want a Session open in another tab to send me home when it's removed, so that I never act on a deleted Session.
104. As a learner, I want to keep Sessions in several Sessions folders, switch between them, add one by typing a path or browsing, and remove one from the list without deleting anything, so that I can organise study by area or drive.
105. As a learner, I want my Sessions folders remembered across restarts, so that I don't set them up again.
106. As a learner, I want a folder switch refused while Claude is working, so that a running call isn't orphaned.
107. As a learner, I want a fixed Sessions folder when the environment sets one, shown with the reason, so that a managed setup can't be changed by accident.

### Reliability and waiting

108. As a learner, I want a progress message for every Claude step ("Grading…", "Building the next round…", …), so that 8–70 second waits feel accounted for.
109. As a learner, I want two quick clicks never to race (commands for a Session run in order), so that my progress and glossary are never overwritten.
110. As a learner, I want almost every command button disabled while Claude is working, so that I can't queue conflicting actions.
111. As a learner, I want an invalid Claude reply retried once automatically before I see an error, so that occasional glitches don't interrupt me.
112. As a learner, I want a failed Claude call shown with its message and a Retry button, so that I can recover with one click.
113. As a learner, I want the page to keep showing my Session if the network blips, with a "The server didn't respond." message, so that I don't lose my place.
114. As a learner, I want to compact Grill's Claude conversation, so that later calls stay fast and cheap in long Sessions.

### Safety

115. As a learner, I want Claude limited to reading files, so that it can never change anything on my machine.
116. As a learner, I want every Session id and file path confined to its Sessions folder and Session folder, so that a crafted request can't read other files.
117. As a learner, I want Documents served so they can never run as web pages, so that a malicious HTML file can't execute in the app.
118. As a learner, I want all Claude text rendered through an escape-first renderer allowing only a tiny markup set, so that model output can't inject markup or scripts.

### Developer stories

119. As the developer, I want a fake-Claude mode that answers every step with plausible canned content, so that I can click through the whole UI without spending tokens.
120. As the developer, I want an opt-in live test suite against the real SDK and real Office, so that I can confirm the real integrations still work.
121. As the developer, I want lint, typecheck and tests as single commands, so that every slice can be verified the same way.
122. As the developer, I want a first spike proving subscription login, skill loading, schema-shaped replies and cross-process resume on this machine, so that nothing is built on a wrong assumption.

## Implementation Decisions

### Scope and sequencing

- This spec covers build-plan slices 0–17, the Grill and shared parts of slice 27 (Rename, Grill Compact, Clear Side questions) and slice 28 (Sessions folders). Learn (slices 18–26, plus Learn's Compact and Clear, and Notes for Claude) is a separate, later spec.
- Learn entry points are **hidden**, not disabled, until the Learn spec adds them: the left-bar "📘 Learn" button, the top-bar Mode switch, the Learn home routes, "📘 Learn this" on missed Questions, the "📘 lesson done" marker, and the home picker for Sessions begun in the other Mode. The disabled "⚙️ Settings" button stays as the guide has it.
- The first ticket is the slice 0 spike on this machine. It also installs the runtime skills (below) because the spike is what proves they load.

### Environment and versions

- Repo root is the project folder; all app code lives in a single `codes` package; the guide stays in `guidance/` unchanged. The default Sessions folder, settings file and conversion cache are gitignored.
- Versions as the guide pins them: Agent SDK 0.3.307 (0.3.310 exists; do not upgrade without re-checking the SDK options), TypeScript 6.0.x (7 exists; stay on 6), Vite 8, Vitest 5, ESLint 10, Hono 4, React 19, zod 4. `@hono/node-server` is unspecified by the guide: use the current 2.x.
- Runtime skills (ADR 0003): copy `grilling`, `teach`, `wait-what` and `domain-modeling` (each folder with its sibling files) from mattpocock-skills plugin 1.3.1 into `guidance/skills/`, then install each into the user's global skills folder under its bare name. Grill lists `grilling`, `domain-modeling`, `wait-what` by bare name; `wait-what` runs only via a prompt starting with `/wait-what`.
- Claude access is via the Agent SDK on the subscription login (ADR 0001), Read tool only, with the options in guide §3.2.
- Office is required for DOCX/PPTX PDF export (ADR 0004), driven read-only from a PowerShell script per guide §2.4.

### Vocabulary changes from the guide (agreed in grilling)

- **Stage** replaces "Grill status": the Grill progress record's field is `stage` (values briefing / active / final / finished), not `status`. "Status" means only a Key idea's standing. UI text is unchanged.
- **Claude conversation** is the term for the SDK's resumable session in UI, tests and docs; the stored field keeps the SDK's name, `sdkSessionId`.
- No legacy-data transform (old `"ended"` stage, `unanswered` Questions): there is no earlier data to import.

### Modules (deep modules, small interfaces; per guide §2.3)

- **Grill rules** (pure): applies a Grill event to progress and plans the next Round. Hides Levels, Statuses, understood-at-Apply, the Hint cap, pick order, Final round grouping, pass/fail and Start over. Rejects illegal events with a rule error. Used as a dry run before spending a Claude call.
- **SessionStore**: the only module touching Session folders. Lists, creates, reads, writes, removes and restores Sessions; validates every read and write with the shared schemas; writes atomically (temp file then rename); enforces path safety; renders the Session glossary file and the Summary Markdown file on every write; deletes Claude conversation transcripts.
- **Ingest**: checks dropped files against the cache by content hash and ingests a batch into a Session folder. Hides hashing, the conversion cache (keyed by content hash plus converter version, completed entries marked by a metadata file written last, built in a temp folder then renamed), the converters and Office export, and whole-batch rejection of duplicate, empty or unsupported files.
- **Converters**: per guide §2.4 table, each labelling locations so Claude can cite them (PPTX with whitespace preserved and speaker notes; turndown escaping disabled; RFC 4180 CSV).
- **OfficePdfExporter** (seam): reports a missing Office application per type and exports a PDF. Real adapter drives PowerShell; fake adapter writes a stub PDF and counts calls.
- **ClaudeRunner** (seam): runs one step request and returns the structured output plus the Claude conversation id; also compacts. Real adapter is the SDK; scripted adapter serves tests and fake-Claude mode, records every request, and receives a typed per-step context so scripts never parse prompts.
- **Tutor** (Grill): one method per step — brief, find sources, build round, grade, hint, explain, side question, simplify, summarize, compact. Hides prompts (guide §3.6, copied exactly), the Grill instruction file (guide §3.4, verbatim), reply schemas, hard and soft reply checks, the single automatic retry, location normalisation, glossary merging, and the fresh-conversation prefix.
- **SessionService**: one ordered command queue per Session (ids compared case-insensitively), busy state with message, last error with the command to retry, cancellation via abort signals (Start over cancels its Mode's commands; Delete cancels all), and view subscriptions.
- **Command handlers**: shared commands and Grill commands, each following the guide's flow: read record → dry-run the rules → set busy → call Tutor → apply event → write. Errors are stored on the view, never thrown to the client (except rule and not-found errors, and a shared command's own failure, which are answered to the request so a shown error keeps its Retry); a handler can redirect Retry to a different command (e.g. grade saved, Summary failed → Retry writes the Summary).
- **Sessions folders**: the saved folders list and current folder (settings file, loose schema keeping unknown keys, atomic save), add/select/remove with the guide's checks and messages, the Windows folder picker, the environment-locked folder, and rebuilding store, service and routes per open folder behind one outer app.
- **HTTP API**: thin; parses with zod, calls a module, maps errors to status codes per guide §2.5.
- **Web**: per guide §4, minus Learn screens and entry points. Every Claude text goes through the shared safe renderer with KaTeX and glossary tooltips.

### Data shapes (shared schemas; types inferred, never hand-written)

- Session: id (= folder name, never changes), title, timestamps, model, Directions, optional copied-from, started-with Mode, optional removed-at, Documents (≥1, with type, hash, extracted-text and PDF-export paths), optional Briefing summary and simpler summary, Key ideas (with sources and added-by-you / not-in-documents flags), Session glossary, and Notes (kept in the schema with an empty default so the Learn spec adds no migration).
- Grill progress: stage, optional Claude conversation id, per-idea Status and Level, Rounds (normal or final, 1–5 Questions each), Side questions, optional Summary.
- Question: id, text, Key idea ids, Level, optional Answer, Hints, gave-up flag, optional Verdicts per idea, feedback and simpler feedback, optional quote with location. Closed when it has Verdicts or a Give up.
- Session view: the Session, Grill progress or null, busy, error. (Learn progress joins in the Learn spec.)
- Home list item: per guide §2.4, with Learn-specific counts omitted until the Learn spec.

### API contract

- Endpoints and error mapping per guide §2.5, except the Learn file route, which arrives with the Learn spec. Session-level routes under the sessions prefix; folder, restore and document-check routes outside it so no Session name collides.
- Session events stream: the current view first, then every new view, or a removed event that ends the stream.
- Commands in this spec: shared — update Briefing, set model, rename Session, edit and delete glossary term. Grill — start, accept Briefing, answer, hint, give up, next Round, Side question, Simplify (Briefing, feedback or Side question answer), write Summary, Start over, Compact, clear Side questions. Notes commands arrive with the Learn spec.

### Claude conversation handling

- Every call stores the returned Claude conversation id on Grill's progress. Start over deletes that conversation's transcript and drops the id; restoring from elsewhere drops it too (transcripts are keyed by folder path). A call with no id that isn't the Briefing gets the fresh-conversation prefix.
- Delete-with-folder removes the Claude projects folder derived from the Session folder path (every non-alphanumeric character mapped to a dash, matched case-insensitively), honouring a config-directory override.

### Start over

- "↺ Start over" stays enabled while Claude is busy, like a Cancel button: story 95 needs it to cancel Grill's work in progress.
- While Learn is hidden, the Start over dialog's Kept line drops the guide's ", and everything in Learn".

### Models and effort (added after the build, 2026-10-25)

- The model list is Opus 5.5 (still the default), Sonnet 5.5 and Fable 5.1, beyond the guide's two. Fable 5.1 costs more than twice Opus 5.5 per token, so it is never the default.
- Every Claude call, Compact included, runs at `high` effort, set by the app. Without it the SDK applied the learner's own Claude Code `/effort` setting (loaded with the user settings for the skills), so a Session's depth changed with whatever was last chosen in Claude Code; Opus 5.5's own default is `medium`. Story 18's trade of depth for speed stays with the model choice.

## Testing Decisions

- A good test drives behaviour through a public seam and asserts on what a learner or caller would observe (responses, views, files written, requests sent to the Claude seam), never on internal structure. Expected values come from the guide or literals, never recomputed the way the code computes them.
- Seams, agreed with the user (guide §5.2, limited to Grill):
  1. **HTTP API in-process (main seam)**, with the scripted ClaudeRunner, the fake Office exporter and temp folders for sessions, transcripts, cache and settings. A test harness gives request access, the recorded Claude requests (filterable by step), a way to wait for a Session's queue to go idle, a restart on the same folders, and default replies per step that a test can override. Most behaviour lives here: full Grill from Briefing to Finished, give-up path, Hint cap, Start over mid-Round, two concurrent Answers serialised, Copy, Delete and Restore (including from elsewhere), resume after restart, Sessions folders, Retry and invalid-JSON recovery, and the Summary-failure redirect.
  2. **Grill rules, table-driven**: Level and Status transitions for every Verdict and Level, the hinted-is-partial cap, pick order, Final round grouping (including the lone leftover pairing and several Final rounds), pass/fail, Start over.
  3. **Ingest with the fake exporter on fixture files**: cache hit across names, re-convert on content change or converter-version bump, duplicate and empty rejection, originals unchanged (by hash), per-type location labelling.
  4. **Safe renderer**: escaping, "$5 and $10" stays text, inline and display maths, glossary tooltips never inside tags.
  5. **A few jsdom component tests**: new-Session form name errors and the Delete, Restore and Start over dialogs.
  6. **Live tests** (opt-in command, long timeout): the real SDK on a tiny PDF; the real Office export.
- Real Claude and Office sit behind the ClaudeRunner and OfficePdfExporter seams; no test outside the live suite touches them.
- Prior art: none in the repo yet (greenfield). The guide's §5.2 harness description is the template; the first API test written becomes the pattern later tests copy.
- Every ticket finishes green on lint, typecheck and the full test suite.

## Out of Scope

- Learn mode entirely: Lessons, Quizzes, Review lessons, Reference sheets, Notes for Claude, Learn's Side questions, Compact and Clear, Learn home and routes, and every Learn entry point in the Grill UI (these are the next spec).
- Everything the guide puts out of scope: sharing, hosting, multiple users, mobile, editing a Session's Documents while keeping progress (use Copy), web research, "ask the author" questionnaires, spaced repetition across Sessions.
- Importing data from the earlier app (no legacy transforms).
- Upgrading the Agent SDK past 0.3.307 or TypeScript to 7.
- The "⚙️ Settings" page (stays a disabled button).

## Further Notes

- Prerequisite the user must do: install git and initialise the repo before implementation starts. Ticket commits and code review depend on it.
- Machine facts checked during grilling: Node 24, Claude Code 2.1.310, Word and PowerPoint COM available, all pinned package versions present on npm.
- The guide's gotchas (§5.3) are binding; the Grill-relevant ones include deleting `$schema` from generated JSON schemas, bare skill names, never moving a Session folder, PPTX whitespace, turndown escaping, PowerPoint single-instance handling, citation-path normalisation, keeping sources and Level names out of Question text, saving progress before writing a Summary, progress messages, and binding to 127.0.0.1 with a helpful port-in-use message.
- Definition of done is the Grill-relevant part of guide §5.4: double-click start with no API key; PDF + DOCX with Directions give an editable Briefing; Rounds of ≤5 with no answers shown, Round 1 Warm-up; no idea understood from Warm-up or Explain alone; wrong Answers get an explanation, exact quote with location, and a new follow-up; Hint, I don't know, Side questions and Simplify work; Grill finishes only after every idea is understood and the Final round passed, with a complete Summary file; close and reopen resumes everything; model, dark mode, Copy, Start over, Delete/Restore, Rename and Sessions folders work.
