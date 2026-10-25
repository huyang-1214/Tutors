# Spec: Learn & Grill — Learn mode

**Status:** ready-for-agent

Source of truth: the rebuild guide in `guidance/` (01-PRODUCT §1.3 Learn rules, 02-ARCHITECTURE, 03-CLAUDE-INTEGRATION §3.5–3.7, 04-UI LearnScreen/LessonView/Quiz/NotesForClaude, 05-BUILD-PLAN slices 18–26 and Learn's parts of 27). This spec scopes and sequences it on top of the Grill app already on master (`.scratch/grill-mode/spec.md` and its tickets' Comments). Where the guide gives exact labels, prompts, instruction files, limits or messages, copy them exactly. Vocabulary follows `GLOSSARY.md`; decisions follow `docs/adr/` and the Grill spec's Implementation Decisions. Deviations agreed in grilling are listed under Implementation Decisions and win over the guide.

## Problem Statement

Grill questions me until I understand my documents, but it assumes I can already make a start on them. When the material is new to me, being questioned cold is discouraging and slow: I need to be taught first. I want the same app to teach me each Key idea of my documents in a short, plain-language lesson written for a newcomer, citing exactly where each point comes from, with a quick practice quiz, and then to connect the ideas so I see how they fit. I want lessons I can keep and reopen offline, reference sheets I can print, a way to ask about anything unclear, and a way to correct Claude when it gets something wrong so later lessons follow my correction. Learn and Grill should share one Session, so I can move between being taught and being questioned on the same documents without converting or briefing twice, and without lesson content leaking answers into Grill.

## Solution

Learn becomes the second Mode of every Session. Either Mode can start first: the first one writes the shared Briefing, the second opens at it with no Claude call, and the Key ideas lock once either Mode passes its Briefing. Learn runs on the `teach` skill in its own Claude conversation. Opening a Key idea writes its Lesson (why it matters, sections with citations, an example, a recap and a 2–4 question Quiz with shuffled, equal-length choices checked instantly without Claude). The next Lesson is picked from Grill's Statuses, weakest first; any idea can be opened directly, and Grill's "📘 Learn this" jumps to it. Once every idea's Lesson is done, Review lessons connect the ideas in groups of up to six; finishing them finishes Learn. Every Lesson is also saved as a standalone HTML page, plus two reference sheets, all opening offline with MathML maths and citations linking to the Document copies. Ask Claude answers questions in Learn; any answer can be simplified, saved as a Note for Claude, or worked into the open Lesson. Notes steer every later Lesson and answer, and Regenerate rewrites a Lesson from scratch in a fresh conversation following them. Learn can be started over, compacted and cleared, and survives Delete, Restore and restarts like Grill.

## User Stories

### Starting with Learn

1. As a learner, I want a "📘 Learn" button in the left bar and a Learn home page, so that I can choose to be taught rather than questioned.
2. As a learner, I want the Learn home to say "Drop your documents, say what matters, and Learn will teach you each key idea in a short lesson.", so that I know what this Mode does.
3. As a learner, I want to create a Session from the Learn home with the same form as Grill, so that starting is the same in both Modes.
4. As a learner, I want a Session started in Learn to write the Briefing in Learn's own Claude conversation, so that Learn can start first.
5. As a learner, I want opening the other Mode on a Session to reuse the Briefing with no Claude call, so that documents are briefed only once.
6. As a learner, I want to edit Key ideas until either Mode passes its Briefing, and see "🔒 The other mode has started, so these key ideas are locked." after that, so that progress in both Modes stays tied to the same ideas.
7. As a learner, I want ideas I add at the Briefing looked up in the Documents when I start learning, held at the Briefing if not found, so that Learn only teaches what the Documents support.
8. As a learner, I want "Say that again, simpler" on the Briefing summary in Learn, shared with Grill once either writes it, so that a newcomer can follow the summary in the Mode meant for newcomers.
9. As a learner, I want a "📘 Learn" / "🔥 Grill" Mode switch on every Session screen, so that I can move between being taught and being questioned.
10. As a learner, I want the Learn home to list only Sessions Learn has started (or that were made in Learn), with "▶ Continue", "Recent sessions" and Learn's own stage chip, so that I see where I stand in Learn.
11. As a learner, I want a picker "Or learn a session you began in Grill" with "📘 Start Learn", and the matching "Or grill a session you began in Learn" on the Grill home, so that I can bring a Session into the other Mode.
12. As a learner, I want home progress to read "Learn d/n lessons · Grill Round r · u/n understood", so that I see both Modes at a glance.
13. As a learner, I want Copy, Restore and the left-bar Mode button to work from the Learn side too, so that Learn is a full peer of Grill.

### Lessons

14. As a learner, I want "Start learning →" on the Briefing to write my first Lesson, so that I begin straight away.
15. As a learner, I want "⏳ Writing your lesson… (usually 30–70 seconds)" while a Lesson is written, so that I know the wait is expected.
16. As a learner, I want each Lesson written only when I open it, so that I don't wait for or pay for lessons I never read.
17. As a learner, I want each Lesson to open with why the idea matters for my Directions, so that I know why I'm reading it.
18. As a learner, I want plain words, every term defined in bold on first use and every acronym spelled out, so that I can read a Lesson with no background.
19. As a learner, I want one idea per Lesson, building on earlier Lessons ("Builds on:" links) rather than re-teaching them, so that each Lesson stays short.
20. As a learner, I want at least one concrete example, taken from the Documents where possible, so that the idea becomes tangible.
21. As a learner, I want maths shown properly and always followed by what it says in words, so that formulas don't block me.
22. As a learner, I want every section to cite its source locations, each opening the source viewer, so that I can check every claim.
23. As a learner, I want a short recap at the end of each Lesson, so that I leave with the gist.
24. As a learner, I want glossary terms to show their definition on hover in Lessons, so that jargon never blocks me.
25. As a learner, I want Lessons rendered safely so model output can't inject markup or scripts, so that Lessons are safe to read.

### Quiz

26. As a learner, I want 2–4 practice questions at the end of each Lesson, single or multiple choice, so that I retrieve the idea rather than just read it.
27. As a learner, I want "(select all that apply)" on multiple-choice questions, so that I know how to answer.
28. As a learner, I want choices of equal length in a shuffled, stable order, so that neither wording nor position gives the answer away.
29. As a learner, I want each question checked instantly without a Claude call, showing right/wrong, the correct choices and an explanation, so that feedback is immediate and free.
30. As a learner, I want my latest answer kept and "Redo" to let me try again, so that I can practise.
31. As a learner, I want a Lesson marked done once every Quiz question is answered, with "✓ Lesson done. Your answers are kept as practice; Grill statuses don't change.", so that I know where I stand and that practice never touches Grill.

### Choosing what to learn

32. As a learner, I want a Key ideas list showing ○ no lesson / 📄 ready / ✓ done and each idea's Grill Status icon, so that I see my progress and my weak spots.
33. As a learner, I want "Next lesson →" to pick the next idea: missed, then partial, then unseen, then understood in Grill, then Briefing order, so that Learn targets what Grill found weak.
34. As a learner, I want to open any idea's Lesson directly from the list, so that I can learn in my own order.
35. As a learner, I want "📘 Learn this" on a missed Grill Question to open that idea's Lesson, so that I can be taught exactly what I got wrong.
36. As a learner, I want "📘 lesson done" next to ideas in Grill's Key ideas panel, so that Grill shows what I've been taught.
37. As a learner, I want "🔥 Grill me on this" at the end of each Lesson, so that I can test myself on it straight away.

### Review lessons and Finished

38. As a learner, I want Review lessons unlocked once every idea's Lesson is done, so that I connect ideas only after learning each one.
39. As a learner, I want ideas grouped into as few Review lessons of up to six as possible, as even as possible, so that each review is manageable.
40. As a learner, I want each Review lesson section to connect 2–3 ideas, every idea covered, and every quiz question to involve at least two ideas, so that reviews really connect.
41. As a learner, I want Learn Finished once every Lesson and Review lesson is done, with a "🎉 Learn finished" card listing my lessons and sheets, so that I know I'm done and can revisit.
42. As a learner, I want a Session with a single Key idea to finish when its Lesson is done, so that Learn never asks for an impossible review.

### Saved pages and reference sheets

43. As a learner, I want every Lesson saved as a standalone HTML page I can open in a new tab ("Open as a page") or from disk offline, so that I can keep and reread my lessons.
44. As a learner, I want saved pages to show maths without the app or the internet, so that they work anywhere.
45. As a learner, I want citations in saved pages to link to the Document copies (at the right page where there's a PDF), so that I can check sources offline.
46. As a learner, I want saved pages to show each Quiz question with its answer behind "Show answer", so that I can practise from the saved page.
47. As a learner, I want a "Key ideas at a glance" reference sheet once I have a Lesson, and "How it all fits together" once I have a Review lesson, both printable, so that I can revise quickly.
48. As a learner, I want saved pages and sheets kept up to date when Lessons, the glossary or Notes change, so that they never disagree with the app.
49. As a learner, I want saved pages served so they can never run scripts, so that model output on disk is safe to open.

### Ask Claude, Simplify and Notes for Claude

50. As a learner, I want to Ask Claude about the Documents in Learn, answered fully (the Quiz is practice) with its location, so that I can clear up confusion.
51. As a learner, I want to have any Ask Claude answer said again, simpler, so that I understand it.
52. As a learner, I want "📘 Add to this lesson" on an answer, rewriting the open Lesson with that point worked in and the changed sections marked "✚ added from your question", so that my Lesson captures what I needed.
53. As a learner, I want to be told the Quiz is written anew (answers reset) when I add to a Lesson, so that I'm not surprised.
54. As a learner, I want to write Notes for Claude, optionally pinned to one Key idea, and edit or delete them, so that Claude follows my corrections.
55. As a learner, I want "📌 Add as note" on an answer to prefill a Note with its simpler text (else the answer), so that saving a correction is one click.
56. As a learner, I want Notes followed in every later Lesson, Review lesson and answer (pinned ones only where that idea is involved), so that I correct Claude once.
57. As a learner, I want Claude to say so when a Note contradicts the page it cites, so that I see both rather than having one quietly picked.
58. As a learner, I want "↻ Regenerate lesson" to rewrite a Lesson afresh from the Documents in a fresh Claude conversation following my Notes, after a confirmation, so that a Lesson with mistakes can be replaced.
59. As a learner, I want to Clear the Ask Claude list and Compact Learn's Claude conversation, so that the panel stays tidy and long Sessions stay fast.

### Session management in Learn

60. As a learner, I want to Start Learn over (after a confirmation listing what's kept, including my Notes and everything in Grill), deleting every Lesson, its files, my Quiz answers, the sheets, Learn's Side questions and Learn's Claude conversation, so that I can relearn from the Briefing.
61. As a learner, I want Learn's Start over to cancel any Learn work in progress and leave Grill untouched, so that the Modes stay independent.
62. As a learner, I want Delete, Restore (including from elsewhere, continuing in a fresh Claude conversation) and restart to keep Learn's Lessons and progress, so that Learn is as durable as Grill.
63. As a learner, I want a Learn error shown on the Learn page with Retry, and a long Learn call shown as busy on the Grill page too, so that I always know what's happening.

### Developer stories

64. As the developer, I want a live spike proving `/teach` works with structured output before Learn is built, so that nothing rests on an untested assumption.
65. As the developer, I want fake-Claude mode to answer every Learn step plausibly, so that I can click through the whole of Learn for free.

## Implementation Decisions

### Scope and sequencing

- This spec covers build-plan slices 18–26 and Learn's parts of slice 27 (Learn Compact, Learn Clear Side questions; Rename is shared and done). It also delivers everything the Grill spec deliberately left for Learn: unhiding every Learn entry point, the Learn counts on the home list item, the Start over dialog's ", and everything in Learn", dropping Learn's conversation id when restoring from elsewhere. Sessions folders need nothing new: Learn commands go through the same service, so the busy refusal already covers them.
- Each Learn entry point appears in the ticket that makes it work (never a dead button): left-bar "📘 Learn", Learn home and routes, the top-bar Mode switch and both home pickers with slice 18; "📘 Learn this", "📘 lesson done" and "🔥 Grill me on this" with slice 21.
- The first ticket is a live spike of `/teach` (below); its lesson call stays as a live test.

### Deviations from the guide (agreed in grilling)

- **Vocabulary carries over from Grill:** Learn's progress field is `stage` (briefing / active / finished), not `status`; the home list item's Learn field is `learnStage` (the guide's `learnStatus`); "Claude conversation" in UI, tests and docs, stored as `sdkSessionId`; no legacy `"ended"` transform.
- **Quiz shuffled once, on save:** `shuffleQuiz` (seed = lesson number × 1000 + question index, mulberry32) runs when a Lesson is saved; choices are stored in shuffled order with `correctIndexes` remapped. Claude's order is never stored, so the in-page Quiz, the saved page and `answerQuiz` share one order.
- **Learn Briefing has Simplify:** `learnSimplify` takes `{target: {kind:"briefing"} | {kind:"sideAnswer", sideQuestionIndex}}` (the guide has only the index). It runs in Learn's conversation and stores the shared `session.briefing.simplerSummary`, which both Briefings show once either Mode has written it (then no button). If Learn has no Claude conversation yet (Grill wrote the Briefing), the Simplify runs in a one-off conversation whose id is not stored and whose transcript is deleted, so Learn's first kept conversation still starts with `/teach `.
- **`learnSideQuestion {question, lessonNumber?}`:** carries the open Lesson so the right pinned Notes go into the prompt.
- **Finished is stricter:** Learn is Finished when every planned Review lesson is done **and** every idea Lesson is done (the guide says only the former). Done-ness is always derived from the Quiz answers, never stored.
- **Single-idea Sessions** get no Review lesson; Learn is Finished once that one Lesson is done.
- **Learn Start over keeps Notes:** Notes are Session-level. Its dialog's Kept line reads "documents, directions, key ideas, glossary and your notes for Claude, and everything in Grill." Grill's Kept line gets back ", and everything in Learn".
- **Saved pages are derived files**, re-rendered like `GLOSSARY.md` and `summary.md` (below), not written once.
- **Error shown per Mode:** `view.error` is shown only on the page of the Mode its command belongs to (shared commands' errors on both); `view.busy` shows on both.

### Gaps in the current code this spec closes

The Grill build assumed one Mode. Slice 18 must fix each of these:
- Grill's `start` always briefs. It must reuse an existing Briefing: if `session.briefing` exists, write Grill progress at the Briefing with no Claude call and no conversation id (the first Grill call then gets the fresh-conversation prefix).
- `updateBriefing` requires Grill progress. It must require only a written Briefing, and lock when either Mode is past its Briefing (`isBriefingEditable`).
- Command dispatch (`app.ts`), error keeping and cancellation (`service.ts`) treat everything not shared as Grill. Route by `modeOfCommand` from a new `shared/modes.ts`; `learnStartOver` cancels every Learn command as `startOver` cancels Grill's.
- `POST /api/sessions` starts only Grill; it must run the `startWith` Mode's start command. The test harness's `postSession` must take `startWith`.
- `SessionView` gains `learn: LearnProgress | null`; the store reads and writes `learn/learn.json`; the home list's `modes`, `learnStage` and `lessonsDoneCount` include Learn.
- `tutor.ts`'s private prompt-line helpers (`directionsLine`, `documentLine`, `ideaLine`, `glossaryLine`, `freshContext`) are shared with the Learn tutor, not copied.
- The web router, `useSession`'s remembered Mode, `AppNavigator`, `SessionTopBar` (back button, Mode switch), `HomePage`/`HomeLists`/`NewSessionForm` (`startWith`), `BriefingScreen` (purpose text, button, Start over, Simplify command) and `SideQuestions` (command types, conversation id) are Grill-only and become Mode-aware.
- `lessonMarkup` is inline-only and never runs on the server; it gains block mode and a MathML output.

### Modules (deep modules, small interfaces; per guide §2.3)

- **Modes** (`shared/modes.ts`): Mode names, `modeOfCommand` (shared / grill / learn by schema), `isBriefingEditable(grill, learn)` (neither Mode past its Briefing; a missing progress counts as at its Briefing), which commands a command cancels.
- **Learn rules** (pure, `server/learn/rules.ts`): `applyLearnEvent`, `shuffleQuiz`, `planReviewLessons`, `nextReviewGroup`, `isReviewUnlocked`, `isLearnFinished`, `lessonFileName`, `nextLessonNumber`; throws `LearnRuleError` (409) on illegal events. Used as a dry run before any Claude call. Shared helpers for both server and web (`isQuizAnswerCorrect`, `isLessonDone`, `pickNextIdea`, Learn file paths) live in `shared/lessonProgress.ts`.
- **Learn tutor** (`server/claude/learnTutor.ts`): brief, find sources, write lesson, write review lesson, rewrite lesson (Add to this lesson), side question, simplify, compact. Hides the Learn prompts (guide §3.6, copied exactly), `learnInstructions.md` (guide §3.5, verbatim), reply schemas, hard and soft checks, the single retry (via the existing step caller), the `/teach ` prefix on Learn's first call in a conversation, and the fresh-conversation context (which goes after the `/teach ` command following "\n\n", as the step caller already does for `/` prompts). It always runs with `mode: "learn"`, Learn's skills and the app's `high` effort, and reads the Session at the start of each command (so a model switch applies from the next call).
- **Learn commands** (`server/learn/learnCommands.ts`): one handler per Learn command, following Grill's flow: read record → dry-run the rules → set busy → call the Learn tutor (passing `context.signal`) → apply event → write. Finding sources for added ideas is shared with Grill's `acceptBriefing`, not duplicated.
- **Lesson documents** (`server/learn/lessonDocuments.ts`): pure rendering of every saved Learn file (lesson pages, both reference sheets, `lesson.css`) from the Session and Learn progress, through `lessonMarkup` in MathML mode.
- **SessionStore** gains `readLearn`, `writeLearn`, `deleteLearnFolder`, `learnFilePath`. Writing Learn progress, or a Session record while Learn exists, re-renders every file under `learn/` (lesson pages, sheets, `lesson.css` copied from the repo), so glossary edits and Grill-added terms reach saved pages. Damaged-folder checks and Restore validation include `learn/learn.json`.
- **Safe renderer** (`shared/lessonMarkup.ts`): adds block mode (paragraphs, `- ` lists, `$$…$$`) and an output option: KaTeX HTML in the page (as now), MathML only for saved pages. Escape-first, no links, no raw HTML, glossary tooltips never inside tags, as now.
- **Scripted runner / fake Claude:** `stepContextSchemas` gains each Learn step's typed context; `fakeClaudeScript` returns plausible Lesson and Review lesson replies that pass the hard checks (and the soft word-count check), so `dev:fake` clicks through all of Learn.
- **Web:** per guide §4 (LearnPage, LearnScreen, LessonView, Quiz, NotesForClaude, Learn parts of SideQuestions, BriefingScreen and HomePage), plus the entry points above. Every Claude text renders through MathText.

### Data shapes (shared schemas; types inferred, never hand-written)

- Learn progress (`learn/learn.json`): stage, optional Claude conversation id, Lessons, Side questions (same shape as Grill's).
- Lesson: number (shared numbering across idea and Review lessons, `nextLessonNumber`), kind idea / review, idea ids (one for an idea Lesson; the group for a review), created-at, file name `NNNN-<slug>.html`, content (title, why it matters, sections 1–6 for ideas / 1–8 for reviews, each with heading, text, ≥1 source, idea ids for reviews, optional added-from-question flag; example with optional source; recap 2–5; builds-on idea ids; reference entries), Quiz 2–4 items (question, kind single / multiple, choices 3–5 in stored shuffled order, correct indexes, explanation, idea ids for reviews, optional chosen indexes).
- Session: unchanged (`notes` already has its empty default). Note: id `n1..`, text ≤2000, optional idea id, created-at.
- Session view: `{session, grill, learn, busy, error}`.
- Home list item: adds `learnStage?`, `lessonsDoneCount`; `modes` includes `learn` once Learn progress exists.

### API contract

- Learn commands: `learnStart`, `learnAcceptBriefing {ideaId?}`, `openLesson {ideaId?}`, `answerQuiz {lessonNumber, questionIndex, chosenIndexes}`, `openReviewLesson`, `learnSideQuestion {question, lessonNumber?}`, `learnSimplify {target}`, `regenerateLesson {lessonNumber}`, `addAnswerToLesson {lessonNumber, sideQuestionIndex}`, `learnStartOver`, `learnCompact`, `learnClearSideQuestions`. Shared: `addNote {text, ideaId?}`, `editNote {noteId, text, ideaId?}`, `deleteNote {noteId}` (no Claude call; keep the shown error, like other shared commands).
- `GET /api/sessions/:id/learn/<path>`: saved Lesson / reference HTML and CSS only, with the guide's CSP (`default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:`) and `nosniff`; path confined to `learn/`; removed Sessions 404 (`readLive`). URLs keep each folder as a real path segment so relative links resolve.
- `GET /api/sessions/:id/docs/<path>`: a Document copy or conversion, confined to `docs/`, with the documents route's rules (`nosniff`; only PDF / TXT / MD / extracted text get viewer content types; anything else downloads).
- Busy messages (guide 02 §2.5): "Reading documents…", "Looking for your ideas in the documents…", "Writing your lesson…", "Writing your review lesson…", "Writing your lesson again…", "Rewriting your lesson with that answer…", "Asking Claude…", "Simplifying…", and "Compacting Claude's memory of this Learn…" (agreed wording; the guide gives only Grill's).
- Refusals the guide doesn't word follow Grill's style: "Learn hasn't started yet.", "Start learning from the Briefing first.", "Learn has no Claude conversation to compact yet.", "There is no lesson N.". Implementers write any others in that style and record them in the ticket Comments.

### Learn rules

- **Start:** `learnStart` does nothing if Learn progress exists; if a Briefing exists, writes Learn at the Briefing with no call; else briefs in Learn's conversation ("Reading documents…") and writes the shared Briefing. Grill's `start` mirrors this.
- **Accept:** `learnAcceptBriefing {ideaId?}` looks up added ideas (holding at the Briefing if any isn't found), sets Learn active (locking ideas), then writes the first Lesson for `ideaId` or the next pick. If the Lesson fails after the accept is saved, Retry is `openLesson {ideaId}` (`RetryWithCommandError`).
- **Next pick (`pickNextIdea`):** ideas without a done Lesson, by Grill Status missed → partial → unseen → understood, then Briefing order (Briefing order alone if Grill hasn't run). "Next lesson →" selects the picked idea's Lesson if it exists, else sends `openLesson`. The server's `openLesson` always writes a Lesson for an idea that has none (the given one, or the first in pick order without a Lesson) and refuses an idea that already has one.
- **Lesson prompt:** "Lessons done so far" lists the idea Lessons **written** (whatever their Quiz state), leaving out the Lesson being regenerated. Grill Statuses come from Grill progress. Notes lines: unpinned Notes plus Notes pinned to the Lesson's idea (for a review: to any idea of its group).
- **Quiz:** hard quiz check and soft word-count check per guide §3.6. `answerQuiz` makes no Claude call, validates indexes (single: exactly one chosen; multiple: at least one), replaces the saved answer, and is refused while Learn isn't active. A Lesson is done when every Quiz question has an answer.
- **Review lessons:** `planReviewLessons` splits ideas in Briefing order into as few groups of ≤6 as possible, as even as possible, larger groups first (7 → 4+3, 13 → 5+4+4), matching Grill's Final round reading. Groups are fixed (ideas are locked). `openReviewLesson` needs every idea Lesson done now and writes the next group without a Review lesson ("Review lesson k of n"). Review lessons already written stay open and answerable even if an idea Lesson later becomes un-done. Review check (hard) per guide §3.6.
- **Finished:** after any event, if every idea Lesson and every planned Review lesson is done, the stage becomes finished. Regenerate and Add to this lesson are allowed only while active, so a finished Learn never goes back. Quizzes lock when Learn isn't active (guide).
- **Add to this lesson** (`addAnswerToLesson`): idea or Review lesson; rewrite step per guide §3.6 (the "Your simpler version of it:" line only when a simpler text exists); soft check: at least one `addedFromQuestion`; the Quiz is re-shuffled and its answers reset; number and file name kept.
- **Regenerate** (`regenerateLesson`): idea or Review lesson; runs with no conversation id (so `/teach ` + fresh context), with the Regenerate line and Notes; on success the Lesson is replaced (number and file name kept, answers reset, added-from-question marks gone), Learn's conversation id becomes the new one and the old transcript is deleted. On failure Learn stays on the old conversation, with Retry.
- **Side questions:** answered fully from the Documents (no open-question check), with Notes lines; stored oldest first, as in Grill. Clear and Compact as in Grill, refused before Learn starts / without a conversation.
- **Start over** (`learnStartOver`): cancels every Learn command, deletes Learn's transcript and the whole `learn/` folder, writes Learn back at the Briefing (no Claude call). Grill, the Session record, Notes and the glossary are untouched. Stays enabled while busy, like Grill's.
- **Restore from elsewhere:** `copyIn` drops Learn's conversation id as well as Grill's; saved Learn files come along and are re-rendered.

### Saved files

- `learn/lessons/NNNN-<slug>.html`, `learn/reference/key-ideas.html` (exists once ≥1 idea Lesson exists; from every idea Lesson's reference entries), `learn/reference/how-it-all-fits.html` (exists once ≥1 Review lesson exists; from Review lessons' reference entries), `learn/assets/lesson.css`. The LearnScreen links to a sheet only when it exists.
- A lesson page shows: "Builds on:" links to those Lessons' pages, title, why it matters, sections (with "✚ added from your question" and "Connects: …" where they apply) and their citation links, example, recap, and the Quiz as questions and choices with a `<details><summary>Show answer</summary>` holding the correct choice(s) and the explanation. No learner answers, no app buttons, no scripts.
- Maths is MathML only (no KaTeX CSS or fonts needed). Glossary tooltips work through CSS in `lesson.css`.
- Citation links are relative, so they work both through the app routes and from `file://`: to the PDF export with `#page=N` (slide N for decks) when there is one, else the extracted text, else the Document copy itself (PDF / TXT / MD). Never an original HTML, DOCX, PPTX or XLSX (a dropped HTML file opened from disk would run).

### Claude conversation handling

- Learn's conversation is separate from Grill's and never shared (guide §3.7). Every call stores the returned id on Learn's progress, except a twice-failed brief (as Grill) and the one-off Simplify above.
- Learn's first call in a conversation starts with `/teach `; a call with no conversation id that isn't the brief also gets the fresh-conversation context after the command. This happens after the other Mode wrote the Briefing, after Start over, after Restore from elsewhere, and on Regenerate.
- Learn Start over and Regenerate delete only Learn's transcript; both Modes share the Session folder's projects folder.

### Busy and errors across Modes

- One command queue per Session across both Modes (guide): a Lesson write makes a Grill command wait; Grill's page shows the busy message and disables its buttons.
- Learn commands are Mode commands: they replace the shown error; shared Notes commands keep it, and a shared command's own failure is answered to the request (as built). The Learn page shows errors of Learn and shared commands; the Grill page shows Grill's and shared ones.

## Testing Decisions

- A good test drives behaviour through a public seam and asserts on what a learner or caller observes (responses, views, files written, requests sent to the Claude seam), never on internal structure. Expected values come from the guide or literals, never recomputed the way the code computes them.
- Seams (guide §5.2, as already built for Grill):
  1. **HTTP API in-process (main seam)** with the scripted runner, fake Office exporter and temp folders, via the existing `testApp` harness (`setReply`, `setCompact`, `gatedReply`, `requestsFor`, `whenIdle`, `restart`; `postSession` gains `startWith`). Learn flows: start with Learn, Grill second with no call (and the reverse), ideas locking from either Mode, first Lesson and its Retry redirect, Quiz and Finished, next pick from Grill Statuses, Review lessons, Side questions with Notes in the prompt, Simplify (including the one-off conversation), Add to this lesson, Regenerate (fresh conversation, transcript swap), Start over cancelling Learn only, Delete / Restore / restart keeping Learn, saved files on disk and their routes' CSP and confinement.
  2. **Learn rules, table-driven:** `applyLearnEvent`, `shuffleQuiz` (stable order, remapped indexes), `planReviewLessons` (group sizes for 1–15 ideas), `pickNextIdea`, Finished conditions including un-done Lessons.
  3. **Safe renderer:** block mode, `$$…$$`, lists, MathML output, plus the existing inline cases.
  4. **Lesson documents:** rendered pages contain no scripts, relative citation targets per Document type, Show-answer details, sheets present only when they should be.
  5. **jsdom component tests:** Quiz, NotesForClaude, and the Learn busy rule (alongside `busyRule.test.tsx`).
  6. **Live tests:** the spike's `/teach` brief + lesson stays as a live test.
- Real Claude and Office stay behind their seams; no test outside the live suite touches them. Every ticket finishes green on lint, typecheck and the full test suite.

## Out of Scope

- Notes in Grill (guide: Notes steer Learn only), Notes carried by Copy (Copy prefills only Directions, model and Documents).
- A queue per Mode; prefetching Lessons; editing Key ideas after either Mode passes its Briefing.
- Everything the Grill spec and the guide put out of scope (sharing, hosting, multiple users, mobile, editing Documents while keeping progress, web research, spaced repetition, the Settings page, upgrading the SDK or TypeScript).

## Further Notes

- The teach skill asks Claude to write workspace files, search the web, open lessons from the command line and question the learner about the mission. Only the Read tool and `learnInstructions.md`'s workspace mapping hold it back; the spike (ticket 01) checks that this holds and records anything that needs the instructions or options changed, raising it with the user before ticket 02.
- **Machine prerequisite added by the spike (agreed 2026-10-25):** Poppler for Windows, with `pdftoppm` on the PATH the app runs with (`winget install oschwartz10612.Poppler`). Claude's Read tool needs it to read a PDF by page range: without it every page read fails (in Grill too, and for the Office PDF exports), and only whole-PDF reads work. See `spike-findings.md`, difference 1.
- Spike numbers for progress messages: lesson 35–45 s on Opus 5.5 at high effort (guide: 33–68 s).
- The guide's gotchas (§5.3) are binding; the Learn-relevant ones are: `/teach ` as a prompt prefix (never in `skills`), unequal quiz choice lengths, lesson text through the escape-first renderer with saved pages under a no-script CSP, and progress messages.
- Definition of done is the Learn part of guide §5.4: Learn writes cited, cold-reader Lessons with fair Quizzes; Review lessons finish Learn; reference sheets open offline; both Modes share one Briefing and folder with separate conversations; Learn never changes Grill Statuses; close and reopen resumes Learn; Start over, Delete/Restore and Notes work in Learn.
