# 14: Home lists and resume

**What to build:** The Grill home lists "▶ Continue <title>" for Sessions in progress and "Recent sessions" with date, stage chip and progress; damaged folders show their problem instead of breaking the page. Closing and reopening the app resumes every Session exactly where it was, including its Claude conversation. Spec: `.scratch/grill-mode/spec.md` (slice 12); list item per guidance/02-ARCHITECTURE.md §2.4, UI per 04-UI.md (HomePage).

**Blocked by:** 05 (Edit the Briefing, then Round 1)

**Status:** ready-for-agent

- [ ] Sessions list endpoint returns Sessions, damaged folders, taken names and the Sessions folder; list items carry stage (`reading` before a Briefing), Round count, understood count and idea count (Learn counts omitted until the Learn spec)
- [ ] Home shows hero, form, "▶ Continue" items and "Recent sessions" with "Reading" / "In progress" / "Finished" chips and progress text "Grill Round r · u/n understood" or "Grill: Briefing"; empty state "No sessions yet."
- [ ] Damaged folders (missing or corrupt Session record) list as "⚠ folder damaged: <problem>"
- [ ] Opening a Session resumes at its stage; the next Claude call resumes the stored Claude conversation
- [ ] The router remembers the last Session visited in the Mode for the left-bar button and forgets it when a Session fails to load
- [ ] API-seam test: play part of a Round, restart the app on the same folders, continue, and assert the resumed conversation id is used
