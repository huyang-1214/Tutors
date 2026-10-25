# 05: The app's own text in Chinese: shared components, home and Briefing

**What to build:** With 中文 selected, the home pages, Session management and the Briefing are in Chinese, along with the components that both Modes share and the Session name rules' messages. Spec: `.scratch/language/spec.md` (Implementation Decisions: The app's own text).

**Blocked by:** 04 (strings module and Language context)

**Status:** ready-for-agent

- [ ] Shared components: SessionTopBar (and the Mode switch), SideQuestions / Ask Claude, SimplerText, ErrorBanner, StartOverDialog, SourceViewer and source links, GlossaryList, MathText-adjacent labels, the centred loading and error states
- [ ] Home and Session management: both home heroes, NewSessionForm (including drop zone, file states, placeholders, the live name-rule messages), HomeLists (chips, Continue, Recent sessions, picker), RestoreSessionDialog, delete dialog, the Sessions-folder bar
- [ ] Briefing screen in both Modes, including the locked view and the "not in documents" flag
- [ ] The web components that show Level / Verdict / Status names and locations use the shared labels from ticket 04
- [ ] Session name rules' messages in both Languages (the shared rules take the strings)
- [ ] The web app's "The server didn't respond." in both Languages
- [ ] No user-facing English left inline in the components this ticket covers
- [ ] Component tests: a handful of representative Chinese labels on each covered screen; existing English tests unchanged

## Comments
