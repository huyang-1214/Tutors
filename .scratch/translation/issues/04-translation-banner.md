# 04: The translation banner

**What to build:** A slim banner at the top of a Session's page in both Modes: "Parts of this Session are in English. Translate them into 中文? (14 pieces, about 6 minutes) [Translate] [Not now]". Translate sends `translateSession`, and Not now hides the banner for this visit. Spec: `.scratch/translation/spec.md` (Web).

**Blocked by:** 01 (`view.translation` and the command schema)

**Status:** ready-for-agent

- [ ] Shown when `view.translation` is not null and no translation is running; hidden while busy with it
- [ ] Text names the pieces' language and the target Language, the count and the minutes; strings in both Languages (shell area)
- [ ] Translate sends `translateSession`; disabled while busy like other Claude buttons; Not now hides it until the Session is opened again
- [ ] On the Briefing, Learn and Grill pages
- [ ] Component tests in English and Chinese; the busy-rule test lists the new buttons

## Comments
