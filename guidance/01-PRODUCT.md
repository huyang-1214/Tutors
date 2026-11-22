# 1. Product: what Learn & Grill does

A local web app, for one person on one Windows laptop, that helps you **fully understand documents**. You drop in files, say what to focus on, and Claude either **teaches** you their key ideas in short lessons (**Learn**) or **questions** you until you understand them (**Grill**). It runs on your Claude Code subscription login, so it needs no API key.

## 1.1 Glossary (use these words in code, UI and tests)

| Term | Meaning |
|---|---|
| **Session** | One study setup: a name, its Documents, Directions, Key ideas, Session glossary and Notes for Claude. It can be run in either Mode, or both. One Session = one folder on disk. |
| **Mode** | How a Session is studied: **Learn** or **Grill**. Each Mode has its own progress and its own Claude conversation. There is **no End**: leaving the page pauses a Mode. |
| **Sessions folder** | A parent folder that holds many Session folders. You can list several and switch between them; one is open at a time. |
| **Document** | A file you give the Session (PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT, MD). |
| **Directions** | What to focus on, why, and how deep (free text, ≤2000 characters). Editable at any Stage from the Session top bar ("✏ Directions", no confirmation): everything Claude writes from then on, in either Mode, follows the new text (the next Lesson, a Lesson written again, Review lessons, Rounds, Hints, Side questions), and each Mode's Claude conversation is told once that they changed. Nothing already written is rewritten: the Briefing, Key ideas, Lessons, Quizzes, Rounds and Summary history stay; the Grill Summary and a Copy show the current text. |
| **Briefing** | Claude's plain-language summary plus 5–12 Key ideas and a starting glossary. You edit the ideas, then Start. Written **once**, by whichever Mode starts first. |
| **Key idea** | One thing from the Documents you must understand. The unit progress is tracked by. Ids `i1`, `i2`, … |
| **Round** | Grill: a batch of up to 5 Questions. |
| **Final round** | Grill: runs once every Key idea is understood. All Questions at Grill level, each connecting 2–3 ideas. |
| **Question** | One prompt in a Round, tagged with the Key ideas it tests and its Level. Ids `r<round>q<n>`. |
| **Level** | 1 Warm-up, 2 Explain, 3 Apply, 4 Grill. Each Key idea has its own current Level. |
| **Answer** | Your free-text reply to a Question. |
| **Hint** | A nudge that doesn't give the answer. Max 3 per Question, each more detailed. |
| **Give up** | "I don't know": shows the explanation, counts as wrong. |
| **Verdict** | Judgement of one Answer for one Key idea: correct / partial / wrong / gave-up. |
| **Status** | Where a Key idea stands in Grill: unseen / missed / partial / understood. |
| **Side question** | "Ask Claude" about the Documents at any time. Never changes a Status. |
| **Simplify** | "Say that again, simpler" (runs the `wait-what` skill). |
| **Session glossary** | Terms from the Documents with plain definitions, collected as you go (both Modes add to it). |
| **Summary** | Grill's record: Directions, each idea's Status and takeaway, mistakes with corrections and quotes, glossary, full history. Written when Grill finishes, or on demand as "Summary so far". |
| **Finished** | Grill: every idea understood **and** the Final round(s) passed. Learn: every Review lesson done. |
| **Lesson** | Learn: a short page teaching one Key idea, ending with a Quiz. |
| **Quiz** | As many practice questions as the Quiz length (single or multiple choice) with instant feedback, checked without calling Claude. Never changes a Status. |
| **Quiz length** | The Setting for how many questions each new Quiz has: 1 to 8, 4 by default, remembered between launches. |
| **Text size** | The Setting for how large the app's text is: Small, Normal, Large or Extra large, Normal by default, remembered between launches. |
| **Model** | The Setting for which Claude model does every Claude call in every Session, chosen from the Model list; remembered between launches (ADR 0010). |
| **Model list** | The models the learner's Claude login offered at the last "Update models", each with the Efforts it supports; until then only Opus 5.5. |
| **Effort** | The Setting for how hard Claude works on each call, from the levels the Model supports (High unless changed); remembered between launches. |
| **Review lesson** | Learn: unlocked once every idea's Lesson is done; connects ideas. Learn's equivalent of the Final round. |
| **Reference sheet** | Printable HTML pages built from Lessons: "Key ideas at a glance" and "How it all fits together". |
| **Note for Claude** | A correction or instruction you write that sticks (Learn uses it in every later Lesson and answer). Can be pinned to one Key idea. |
| **Page set** | A folder you pick (it may sit in a Sessions folder beside the Sessions, never a Session's folder or inside one), holding pages saved from one or more Web links: each page as fetched (`pages/`), its main text (`text/`) and an index of their addresses and titles (`page-set.json`). Readable without the app. Saving into it again adds and updates pages, never deletes. |
| **Copy** | A new Session started from an existing one, with its Documents and Directions prefilled. Fresh progress. |
| **Start over** | Reset **one Mode** to its Briefing. Keeps Documents, Directions, Key ideas, glossary. Deletes that Mode's progress and Claude conversation. |
| **Delete / Restore** | Act on the whole Session. Delete either hides it (restorable) or deletes the folder. Restore brings it back, or copies one in from another folder. |

## 1.2 Decisions (the "why" behind the design)

1. **Subscription login via the Claude Agent SDK**, not the Messages API with a key. It also loads global skills from `~/.claude/skills`. Setting `ANTHROPIC_API_KEY` would switch auth with no code change.
2. **Skills are loaded unchanged.** Grill runs on the `grilling` skill and Learn on the `teach` skill. The app layers its own instructions on top through the system prompt and overrides what doesn't fit (e.g. grilling's "recommended answer" convention). The skill files are never edited.
3. **Understood only at Apply or higher.** A correct answer at Warm-up or Explain, or any hinted answer, gives **partial** only. Quick recall feels like mastery when it isn't.
4. **Word and PowerPoint are also exported to PDF** through the installed Office (read-only), next to their extracted text. Text-only extraction lost equations, charts and images. Claude reads the text first and opens the PDF only for pages that need visuals. So the app needs Microsoft Office.
5. **Learn and Grill share one Session folder**, with separate progress and **separate Claude conversations**. That way the documents are converted and briefed once, and lesson content never leaks quiz/answers into grilling. Progress flows one way: Learn reads Grill's statuses, never writes them.
6. **No End session.** Both Modes simply carry on; Grill has "📝 Summary so far" instead.
7. **Model and Effort are app Settings** (ADR 0010), chosen on the Settings page from the Model list: **Opus 5.5 at High** until the learner chooses otherwise. Every Claude call in every Session reads them as it starts, so a change applies from the next call; a running call keeps what it started with. Sessions keep no model.
8. **Convert once, across all Sessions**: a conversion cache keyed by the file's SHA-256.
9. Server binds to **127.0.0.1 only**. Single user, no auth.
10. **Pages built by JavaScript are read in the installed Microsoft Edge (else Google Chrome)**, run headless and locked down (ADR 0008): a plain fetch of such a page (Notion, most wikis) has no text. So reading them needs Edge or Chrome; Edge comes with Windows. Without either, those pages stay "nothing readable". A public Notion site's pages (`*.notion.site`) are read first from Notion's own page data instead (ADR 0009): faster, whole (toggles included) and without the browser, which stays the fallback when that fails.

## 1.3 How a Session goes

### Creating
1. The app opens on Home (`/`), the one place Sessions are made. Drop files, name the Session, type Directions, then "📘 Start with Learn" or "🔥 Start with Grill": either creates the Session and opens it in that Mode.
   - Name suggested as `<yyyy-mm-dd> <first file name>`; a Copy suggests `<original> copy`, `<original> copy (2)`…
   - Name rules: required, ≤60 chars, letters/digits/space/`- _ . · ( )` only, can't start with a space, can't end with space or dot, no Windows reserved names (CON, NUL, COM1…), unique among folders (case-insensitive, including removed ones). Checked live in the form and again on the server.
   - Each dropped file is hashed **in the browser**; the form shows "✓ already converted" / "will be converted" / a problem (e.g. Office not installed) before Start.
2. Server copies files into the Session folder, converts (or copies from cache), then the starting Mode writes the Briefing ("Reading documents…").
3. Pages from a Web link are always kept in a **Page set**: "💾 Save pages from a link…" (beside "📂 Add a Page set…" in the new-Session form) opens a dialog that finds a link's pages and saves the ticked ones to a folder, with no Session made. Saving reads the pages already fetched, so it never fetches again, and works while Claude is busy. A new Session takes a Page set's pages with "📂 Add a Page set…", or at once when the form's dialog saves it: they join the Documents list with their addresses, nothing is fetched, and the Session keeps the Page set's Web links so a Copy can find the pages again from the site ("Find pages again…" opens the dialog filled with the link and its Reach).

### Briefing (shared)
- Shows the summary (with "Say that again, simpler"), the Key ideas (editable: reword, delete, add) and the glossary.
- Key ideas can be edited **only while neither Mode has gone past its Briefing**. After that they're locked.
- An idea you **add** gets its sources looked up by Claude on Start. If none are found it's flagged "not in documents" and the Mode stays at the Briefing so you can keep or remove it; Start again continues.
- If the other Mode already wrote the Briefing, this Mode opens at it with **no Claude call**.

### Grill rules
- **Start at Warm-up:** every idea starts unseen at Level 1, so Round 1 is all Warm-up.
- **Per-idea levels:** correct → up one (max 4); partial → stay; wrong or gave-up → down one (min 1).
- **Status per verdict (normal round):** correct + unhinted + question level ≥3 → understood; correct otherwise → partial; partial → partial; wrong/gave-up → missed.
- **Hints:** ≤3 per Question; a hinted answer is capped at partial (the app enforces it; Claude grades the answer itself).
- **Each answer is graded on submit.** Follow-ups go into the **next** Round, never the same question reworded.
- **Choice Questions:** besides an Open answer, a Question can be **Single choice** (one right option) or **Multiple choice** (pick every right option), with 3–5 options, an explanation and a quote written with it. The app shuffles the options when the Round is saved (seeded by Session, Round and Question). A choice Answer is checked at once with **no Claude call**, and is final: Single → correct or wrong; Multiple → every right option and nothing wrong is correct, some right and nothing wrong partial, any wrong pick wrong. The Verdict applies to every idea on the Question, and the rules above and below move Levels and Statuses unchanged (a Hint still caps it at partial). The explanation becomes the feedback and the quote is kept, even when right. Give up on one makes no Claude call either. Rounds saved before choice Questions are all Open answers.
- **Picking ideas for a normal Round:** missed → partial → unseen, Briefing order within each, max 5, one idea per Question. Understood ideas only come back in the Final round.
- **Final round:** starts once every idea is understood. Up to 5 Questions at Level 4, each linking 2–3 ideas (spread as evenly as possible), covering ideas not yet covered by this series of Final rounds; a lone leftover idea is paired with another. Many ideas → several Final rounds in a row.
- **Passing a Final round:** every verdict correct and unhinted. Otherwise the failed ideas drop to partial at Level 3 and Grill returns to normal Rounds. Passing when every idea is covered → **Finished**, and the Summary is written automatically.
- **Grill status:** briefing → active → final → finished.
- **Side questions** (Ask Claude) never give away an open Question's answer: Claude replies with a hint instead (marked as a hint).
- **Simplify** works on the Briefing summary, feedback and Ask Claude answers, never on an open Question.
- **Feedback** short of correct always includes an exact quote and its location (file + page/slide/sheet/heading). Clicking the location opens the source viewer.
- **📝 Summary so far**: any time after the Briefing; writes the Summary from the progress now (replacing older), Grill carries on. `grill/summary.md` is kept in sync.
- **Start over (Grill)**: deletes every Round, Answer, Side question, the Summary and Grill's Claude conversation transcript. Ideas back to unseen L1, status back to briefing (saved Briefing shown, no Claude call).
- **Compact**: runs `/compact` on the Mode's Claude conversation so later calls are smaller. **Clear Ask Claude answers** empties the Side question list.

### Learn rules
- **One Lesson per Key idea.** Written only when you open it (no prefetch; ~30–70 s), with a progress state "Writing your lesson…".
- **Next pick:** ideas without a done Lesson, ordered by Grill Status missed → partial → unseen → understood, then Briefing order (Briefing order alone if Grill hasn't run), never the idea whose Lesson is open: "Next lesson" always moves on, and an unfinished Quiz waits in the list. You can also open any idea's Lesson directly. Grill's "📘 Learn this" opens that idea's Lesson.
- **Cold-reader friendly:** why it matters (in terms of Directions), plain words, every term defined in **bold** on first use, one idea per lesson, builds on earlier lessons, ≥1 concrete example, maths in LaTeX followed by words, every section cites sources, short recap.
- **Quiz:** exactly the Quiz length's number of questions (Claude retried once if not, then kept as written), each single (exactly 1 correct) or multiple (≥2 correct). Choices of equal word count (Claude retried once if not). The app **shuffles choices** with a seeded RNG (seed = lesson number × 1000 + question index) so the order is stable and Claude's order gives nothing away. Each question checked at once, feedback + explanation shown; the latest answer is saved (Redo replaces it; "Redo quiz" at the top of the Lesson clears every question at once, and the saved answers stay until each is checked again, so progress never goes back; until then the score at the top counts only the answers on show, and "Lesson done" is hidden).
- **A Lesson is done** once every Quiz question is answered.
- **Review lessons:** unlocked when every idea's Lesson is done. Ideas are grouped in Briefing order into as few groups as fit ≤6 ideas each, as even as possible. Each section connects 2–3 ideas; every idea covered; every quiz question involves ≥2 ideas. When every Review lesson is done → Learn **Finished**.
- **Learn status:** briefing → active → finished.
- **Add to this lesson:** from an Ask Claude answer, rewrite the Lesson with that point worked in; changed sections show "✚ added from your question"; the Quiz is rewritten (answers reset).
- **Regenerate lesson:** write a Lesson again from the documents in a **fresh** Claude conversation (the old one had mistakes), with the Notes; Quiz answers reset. Learn continues in the new conversation.
- **Notes for Claude:** add/edit/delete; optionally pinned to one Key idea. Used in every Lesson, Review lesson and Ask Claude answer written after (pinned notes only for that idea's Lesson and Reviews covering it). Where a note contradicts the cited page, Claude must say so.
- **Saved files:** every Lesson is also a standalone HTML page in `learn/lessons/NNNN-<slug>.html`, plus reference sheets in `learn/reference/`, sharing `learn/assets/lesson.css`. They open offline (maths as MathML) and their citations link to the Document copies; a web Document's citation links to its offline text and shows the address it was fetched from ("🌐 https://…").
- **Start over (Learn):** deletes the whole `learn/` folder and Learn's transcript; back to the Briefing.
- Each Lesson ends with "🔥 Grill me on this" (opens Grill on that Session).

### Session management
- **Home:** what the app opens on, and where Sessions are made: the Sessions folder bar, the new-Session form ending with a Start button per Mode, then "Continue": up to 5 rows, one per Mode in progress, newest Session first, with links to each Mode's page. Before there are any Sessions it shows "How it works" instead.
- **Learn and Grill pages:** where you pick what to study in that Mode; no form. Each lists every Session in the open Sessions folder in three groups: **In progress** in this Mode ("▶ Continue"; a Session still being read counts in the Mode it was started with), **Not started** in this Mode ("📘 Start learning" / "🔥 Start grilling" opens it in this Mode, which starts it), **Finished** in this Mode. Every row has its progress, date, ⧉ copy and 🗑 delete; ↺ Restore sits beside the page's heading. Damaged folders (missing/corrupt `session.json`) are listed with the problem. With no Sessions: "No sessions yet." and "＋ New session" (to Home).
- **Rename:** changes the shown title only; the folder name (= Session id) never changes (resume depends on it).
- **Delete:** asks "also delete the folder?" No (default) → sets `removedAt`, hidden, restorable. Yes → deletes the folder and the SDK transcripts for it. A running Claude call is cancelled first. Originals and the cache are never touched.
- **Restore:** lists removed Sessions; or copy a Session folder in from elsewhere (validated, name must be free; each Mode continues in a fresh Claude conversation because transcripts are keyed by folder path).
- **Copy as new session:** Home's form prefilled with the original's Directions and Documents (each can be kept or dropped, more can be added), with both Start buttons; progress starts fresh.
- **Sessions folders:** a bar on Home and on the Learn and Grill pages shows the open folder, a picker to switch, "＋ Add folder…" (type a path or 📂 Browse… the Windows folder picker) and "Remove from list" (forgets it; nothing is deleted; the last one can't be removed). Saved in `settings.json` at the repo root (gitignored). A switch is refused while Claude is working. If env `SESSIONS_DIR` is set, the folder is fixed and the bar just shows it with the reason.
- **Quiz length:** "Questions per quiz" on the Settings page, 1 to 8 (default 4), saved in `settings.json`. Every Quiz written from then on has that many questions: idea Lessons, Review lessons, Add to this lesson and Regenerate. Quizzes already written keep theirs until their Lesson is regenerated.
- **Text size:** "Text size" on the Settings page, Small / Normal / Large / Extra large (default Normal), saved in `settings.json`. It enlarges text only, at once, everywhere in the app, and in saved Learn pages opened (or reloaded) from then on; layout widths, Visuals and exported PDFs keep their size. The browser's zoom stays the way to enlarge everything.
- **Model and Effort:** "Model" and "Effort" on the Settings page, saved in `settings.json`. The Model is chosen from the Model list (until "Update models" is pressed, Opus 5.5 alone). "Update models" fetches the models the learner's Claude login offers, with their Efforts, only when pressed and without sending Claude a message; beside it is when the list was last updated. An alias row such as "Default (recommended)" stays an alias and shows the model it points to. When the saved Model is no longer offered it switches to the list's default with a one-line notice; a failed update changes nothing and shows why; the Effort from the levels that Model supports, and the row is hidden for a Model without effort. Switching to a Model that lacks the chosen Effort falls back to High, or to the Model's own default when High isn't offered either. Every Session, including ones made earlier, uses them from the next Claude call: Lessons, the Briefing, Rounds, Verdicts, Hints, Side questions, Simplify, Translations and compacting.
- **Dark mode** switches on every page.
- **Errors:** a failed Claude call shows its message with **Retry** (re-sends the failed command). Invalid Claude JSON is retried once automatically first.

## 1.4 Out of scope

Sharing, hosting, multiple users, mobile, Edit session keeping progress (adding/removing Documents later; use Copy), research (Claude never searches the web itself; the learner may add pages from a link they give), "ask the author" questionnaire, spaced repetition across Sessions.
