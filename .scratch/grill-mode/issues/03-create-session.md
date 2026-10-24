# 03: Create a Session from PDF, TXT or MD

**What to build:** From the Grill home, a learner drops PDF, TXT or MD Documents, names the Session (with live name checks), writes Directions, picks a model and presses Start; a Session folder is created holding copies of the Documents and the Session record, and the browser moves to the Session page. No conversion yet. Spec: `.scratch/grill-mode/spec.md` (slice 2, first half); UI per guidance/04-UI.md (DropZone, NewSessionForm), rules per guidance/01-PRODUCT.md §1.3 and 02-ARCHITECTURE.md §2.4, §2.6.

**Blocked by:** 02 (Scaffold)

**Status:** ready-for-agent

- [ ] Drop box accepts drops and click-to-browse; unsupported files are listed with their problem; a file dropped elsewhere on the page doesn't open in the browser
- [ ] Each file is hashed in the browser; same content twice is left out with the guide's message; files can be removed before Start
- [ ] Name is suggested as `<yyyy-mm-dd> <first file name>` until typed; every name rule is checked live in the form and again on the server (including case-insensitive uniqueness)
- [ ] The form shows the target folder, the lock note, and disables Start for no Documents, a name problem or a file problem
- [ ] SessionStore creates the Session folder with copies of the Documents (sanitised names, `name (2).ext` for clashes) and a schema-valid Session record, written atomically; originals are never modified
- [ ] Session ids and file paths are confined to the Sessions folder (API returns 404 otherwise)
- [ ] API-seam tests cover create, name rejections (400) and path-safety; jsdom test covers form name errors
