# 06: Answer, Verdict and feedback

**What to build:** The learner submits an Answer; it is graded at once. Each tested Key idea gets a Verdict, its Level and Status move per the rules, and anything short of correct shows plain feedback plus an exact quote whose location opens the source viewer at the right page, slide, sheet or heading. Spec: `.scratch/grill-mode/spec.md` (slice 4); rules per guidance/01-PRODUCT.md §1.3, prompt per 03-CLAUDE-INTEGRATION.md §3.6 (grade), UI per 04-UI.md (Feedback, SourceViewer, QuestionCard running/closed).

**Blocked by:** 05 (Edit the Briefing, then Round 1)

**Status:** ready-for-agent

- [x] Submit sends `answer`; the card echoes the Answer with "⏳ Grading…" while busy
- [x] Grade reply must carry a Verdict for exactly the tested ideas and a quote when any Verdict is short of correct (hard checks)
- [x] Grill rules (table-driven): correct → Level +1 (max 4), partial → stay, wrong → Level −1 (min 1); Status: correct + unhinted + Level ≥3 → understood, correct otherwise → partial, partial → partial, wrong → missed
- [x] Closed card shows the Verdict badge, feedback, the quote as “…” and a location link; colour follows the worst Verdict
- [x] Source viewer opens on the link: PDF (or Office file with a PDF export) in an iframe at the page/slide; text Documents fetched as text with the quote, slide, sheet or heading highlighted and scrolled to; missing file shows "This document isn't in the session."
- [x] Documents are served with `nosniff`, and only PDF/TXT/MD/extracted text get viewer content types; nothing runs as a web page
- [x] API-seam tests: correct, partial and wrong Answers move Levels and Statuses as the rules say; two Answers sent at once are graded in order

## Comments

- 2026-10-24: Done. Notes for later tickets:
  - Rules: new event `answerGraded {questionId, answer, verdicts, feedback, quote?}` and a new export `questionToAnswer(progress, questionId)`, the dry run before the grade call (unknown or closed Question → rule error). The Level/Status change uses the Question's Level (guide: "question level ≥3"). Final-round pass/fail (ticket 09) isn't there: an Answer in a final Round would follow the normal rules today.
  - Pulled forward from ticket 07, since one rule covers both: `countedVerdict` in the new `shared/grillLimits.ts` turns a hinted correct into partial, and both the rules (Level and Status) and Feedback (colour, " (with a hint, so it counts as partial)") use it. The rules table has a hinted row. What ticket 07 still owns: the `hint`/`giveUp` commands, the grade prompt's "Hint k you gave before this answer" lines and the "Grade the answer itself…" line (left out of the prompt here), and "— I don't know —" with "⏳ Explaining…". The card already echoes "— I don't know —" for a closed Question with no Answer, and shows `busy.message` while its Answer is graded.
  - `shared/grillLimits.ts` also holds `maxHints` and `isQuestionClosed` (guide §2.2), used by the rules and the QuestionCard.
  - A blank Answer is refused with a rule error ("Write an answer first."); the Submit button is disabled while blank or busy.
  - `busy` has no `questionId` (the guide's shape has one): the card finds its Question from `busy.command.questionId`. Hint and Give up commands carry `questionId` too, so ticket 07 can do the same, or add the field.
  - Grade step context: `{questionId, question, level, ideas: [{id, title, sources}], hints, answer}`. Fake Claude grades by length (<20 characters wrong, <60 partial, else correct) and quotes the tested idea's first source, so the viewer opens on a real Document.
  - `SourceLink` (in `SourceViewer.tsx`) is the reusable location link plus viewer; ticket 10's Side question answers can use it. The viewer renders in place, so the link can't sit inside a `<p>`.
  - The store now serves the `pdf` view as `application/pdf` whatever the Document's type, ready for ticket 13's PDF exports. Ticket 12 still has to make `?as=original` of DOCX/PPTX/XLSX/CSV/HTML download (guide §2.5 "anything else downloads"); today only PDF/TXT/MD exist, and those already get viewer types. A test now pins that a Markdown file holding a script is served as `text/plain` with `nosniff`.
  - Checked by running the app (`--fake-claude`): a wrong Answer on an MD Session → "Not quite", feedback and quote; the link opens the text viewer with the quote marked across a line break and scrolled to (clamped at the bottom); Escape and an outside click close it. A PDF Session opens the iframe at page 3; correct and partial cards are coloured green and yellow (dark mode too); a quote citing a file not in the Session shows "This document isn't in the session.". The running "⏳ Grading…" state is covered by the API test, not seen in the browser (fake Claude answers too fast).
