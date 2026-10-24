# 06: Answer, Verdict and feedback

**What to build:** The learner submits an Answer; it is graded at once. Each tested Key idea gets a Verdict, its Level and Status move per the rules, and anything short of correct shows plain feedback plus an exact quote whose location opens the source viewer at the right page, slide, sheet or heading. Spec: `.scratch/grill-mode/spec.md` (slice 4); rules per guidance/01-PRODUCT.md §1.3, prompt per 03-CLAUDE-INTEGRATION.md §3.6 (grade), UI per 04-UI.md (Feedback, SourceViewer, QuestionCard running/closed).

**Blocked by:** 05 (Edit the Briefing, then Round 1)

**Status:** ready-for-agent

- [ ] Submit sends `answer`; the card echoes the Answer with "⏳ Grading…" while busy
- [ ] Grade reply must carry a Verdict for exactly the tested ideas and a quote when any Verdict is short of correct (hard checks)
- [ ] Grill rules (table-driven): correct → Level +1 (max 4), partial → stay, wrong → Level −1 (min 1); Status: correct + unhinted + Level ≥3 → understood, correct otherwise → partial, partial → partial, wrong → missed
- [ ] Closed card shows the Verdict badge, feedback, the quote as “…” and a location link; colour follows the worst Verdict
- [ ] Source viewer opens on the link: PDF (or Office file with a PDF export) in an iframe at the page/slide; text Documents fetched as text with the quote, slide, sheet or heading highlighted and scrolled to; missing file shows "This document isn't in the session."
- [ ] Documents are served with `nosniff`, and only PDF/TXT/MD/extracted text get viewer content types; nothing runs as a web page
- [ ] API-seam tests: correct, partial and wrong Answers move Levels and Statuses as the rules say; two Answers sent at once are graded in order
