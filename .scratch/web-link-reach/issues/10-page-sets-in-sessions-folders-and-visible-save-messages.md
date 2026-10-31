# 10: Page sets in Sessions folders, and save messages that can be seen

**What to build:** The learner pressed Save in the "Save pages from a link" dialog with `C:\my_data\Tutors\Databricks Engineer\weblinks2`, inside their listed Sessions folder `C:\my_data\Tutors\Databricks Engineer`. The save was refused ("Page sets are kept outside Sessions folders…"), but the message appeared below the Save row in the dialog's scrolling area, off screen with a long page list and Extra-large text; the Save row also ran past the dialog's right edge (Cancel cut off). So nothing seemed to happen. Spec: `.scratch/web-link-reach/spec.md` (settled Q24, amending Q15); glossary **Page set**.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] PageSetStore `save`: allow a folder inside a listed Sessions folder; refuse a folder that *is* a listed Sessions folder, and any folder inside a Session's folder (a folder at or below one whose own folder holds `session.json`, between the Sessions folder and the target), with worded refusals in both Languages (replace `insideSessionsFolder`)
- [ ] Sessions listing (the home page, `takenNames`, damaged folders): a folder in the open Sessions folder holding `page-set.json` (and no `session.json`) is a Page set: not listed as a Session nor as damaged; a new Session can't take its name (the folder exists)
- [ ] Dialog layout (`SavePagesDialog.tsx`, `SavePageSet.tsx`, `styles.css`): the save panel (folder row, Save/Cancel, working text, refusal, saved message) stays visible at the dialog's bottom however long the list (e.g. a sticky footer, with the list scrolling above it); the folder row wraps rather than overflowing at every Text size, Extra large included; a new refusal or saved message is visible without scrolling
- [ ] Same for the new-Session form's use of the dialog
- [ ] Docs: `guidance/02-ARCHITECTURE.md` (the refusals, the listing rule), `guidance/04-UI.md` (the dialog's footer)
- [ ] Tests: API-seam tests (save inside a Sessions folder works; a Sessions folder itself and a folder inside a Session refused, both Languages; a Page set folder in the open Sessions folder not listed as a Session or damaged); component tests: the refusal and saved message render in the footer element, the folder row has the wrapping class
