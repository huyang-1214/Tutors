# 04: Save pages to a Page set

**What to build:** Found pages can be saved to a folder the learner picks, as a Page set, without creating a Session. "💾 Save ticked pages to a folder…" sits beside Start in the new-Session form once pages are listed, and "💾 Save pages from a link…" on the Welcome page opens the link row in a dialog that ends in "Save to a folder…". Saving into the same Page set again adds and updates pages and never deletes. Spec: `.scratch/web-link-reach/spec.md` (settled Q14, Q15, Q16, Q18, Q19, Q20; defaults on saving, the folder picker, file names and the saved message; Modules: PageSetStore, Page set API, Web form).

**Blocked by:** 01 (Reach, stored with each Web link)

**Status:** ready-for-agent

- [ ] PageSetStore `save(folder, { webLinks, pages })`: writes `page-set.json`, `pages/<title>.html` (the original from the fetched-pages store by id) and `text/<title>.md` (its main text); creates a missing folder; refuses a non-empty folder without `page-set.json`; writes only inside the folder, atomically
- [ ] Saving again: new pages added; a page whose address is already there with a different id replaced, keeping its file names; others kept; Web links merged; returns counts of added, replaced and kept
- [ ] File names from titles with the Document name rule; a repeated title gets " (2)"
- [ ] API: `POST /api/page-sets/save`, `POST /api/page-sets/browse` (the Windows folder picker, "Choose a folder for the Page set"), `POST /api/page-sets/reveal`; allowed while Claude is working; never fetches
- [ ] New-Session form: "💾 Save ticked pages to a folder…" beside Start when found pages are listed; the folder picker or a typed path, suggested subfolder named after the start page's title; "Saved 12 pages to … · 📂 Open folder"
- [ ] Welcome page: "💾 Save pages from a link…" below the Mode cards, opening a dialog with the link row (address, Reach, page limit, Find pages, progress and Cancel, tick list) ending in "Save to a folder…"; the link row component is shared with the form
- [ ] Strings in English and Chinese
- [ ] Docs: `guidance/02-ARCHITECTURE.md` (PageSetStore, API), `guidance/04-UI.md` (Save button, Welcome entry and dialog), `guidance/01-PRODUCT.md` (Page sets)
- [ ] Tests: API-seam save, save again, refusal, file names (temporary folder); component tests for the Save button, saved message, Welcome entry and dialog in both Languages
