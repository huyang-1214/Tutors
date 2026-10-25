# 11: Simplify ("Say that again, simpler")

**What to build:** "Say that again, simpler" on the Briefing summary, on feedback for a closed Question, and on Side question answers asks Claude (through the `wait-what` skill, which reads the Session glossary file) to restate the text for a newcomer; the simpler version shows under the original. Never offered on an open Question. Spec: `.scratch/grill-mode/spec.md` (slice 9); prompt per guidance/03-CLAUDE-INTEGRATION.md §3.6 (simplify), UI per 04-UI.md (SimplerText).

**Blocked by:** 06 (Answer, Verdict and feedback), 10 (Side questions and glossary editing)

**Status:** ready-for-agent

- [x] `simplify` accepts the three targets (Briefing, feedback by Question id, Side question answer by index) and stores the simpler text on that target
- [x] The prompt starts with `/wait-what ` exactly as the guide gives it
- [x] UI shows the button, "⏳ Simplifying…", then "💬 <simpler>"
- [x] Simplifying feedback of an open Question is rejected by the server (409) and never offered in the UI
- [x] API-seam tests for each target and the open-Question rejection

## Comments

- 2026-10-25: Done. Notes for later tickets:
  - **simplify step**:
    - Its context is `{text}` and the reply is `{simpler}`, with no glossary terms and no check beyond the schema. The prompt is the guide's line alone. Nothing may come before `/wait-what`, so when the fresh-conversation prefix arrives (Start over, ticket 16), it must not be prepended to this step: put it after the text, or skip it, since wait-what reads the Session glossary file and the Documents rather than the conversation.
    - Every target needs Grill started ("Grill hasn't started yet."). The Briefing target uses `session.briefing.summary` and stores `simplerSummary`. The feedback target goes through the Grill rules (`questionToSimplify` as the dry run, then the `feedbackSimplified` event), so an open Question is refused with "Answer that question first: only its feedback can be said again, simpler." and an unknown one with "There is no question rXqY.". The Side answer target stores `simpler` on `sideQuestions[index]`, oldest first, and an index out of range gets "There is no such Side question.". Every refusal is a 409 with no Claude call.
    - Simplifying again replaces the simpler text. The UI only offers the button while there is none.
    - Statuses, Levels and the glossary never change; only the Claude conversation id is updated.
  - **UI**: `SimplerText` shows the button, "⏳ Simplifying…" only under the target Claude is working on (other buttons are disabled), then "💬 <simpler>". `Feedback` carries it, so the Summary's "Mistakes and corrections" offers it too, as the guide's Feedback component does. Side answers send their oldest-first index although the list is newest first.
  - **For ticket 20** ("🧹 Clear"): Side answers are named by index, so a clear while a simplify is queued could land the simpler text on a different answer, or be refused. Refusing a stale index, or clearing `simpler` with the list, keeps that safe.
  - **Checked by running the app** (`--fake-claude`): the Briefing, a Give up's explanation and a Side answer each showed fake Claude's "💬 …" under the original. Open Questions showed no button.
