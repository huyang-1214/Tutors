# 06: The new-Session form saves pages from a link through the dialog

**What to build:** The inline "🌐 Add pages from a link:" row leaves the Learn and Grill new-Session form. In its place is the same "💾 Save pages from a link…" button the Welcome page has, opening the same dialog (address, Reach, page limit, Find pages, progress and Cancel, tick list, Save to a folder). Once the dialog saves, the new Page set joins the form's Documents list as if added with "📂 Add a Page set…", and the dialog closes. Copy's prefilled Web links each offer "Find pages again…", opening the dialog filled with that link and its Reach. Spec: `.scratch/web-link-reach/spec.md` (settled Q21, amending Q16).

**Blocked by:** none (01–05 and the review fixes are merged)

**Status:** ready-for-agent

- [ ] Form: the inline link row, its progress and found-pages list are gone; "💾 Save pages from a link…" sits where the row was, beside "📂 Add a Page set…"; the form's "💾 Save ticked pages to a folder…" goes too (an added Page set is already saved)
- [ ] The dialog is the Welcome page's (`SavePagesDialog.tsx`), reused, with an optional "on saved" outcome: in the form it adds the saved Page set to the Documents list (through the existing open path, so ids and addresses are as for "📂 Add a Page set…") and closes; on the Welcome page it behaves as now
- [ ] Copy: kept web Documents stay as now; each prefilled Web link is listed with "Find pages again…", which opens the dialog with that address, Reach and clicks filled in; Start still records the Session's Web links (a Page set's own, and the Copy's prefilled ones not yet found again)
- [ ] Name suggestion from a Page set's start page keeps working; the large-total warning counts Page set pages as now
- [ ] Remove code and strings left unused (inline-row hooks, `home.webLink` strings only the row used), in both Languages
- [ ] Docs: `guidance/04-UI.md` (the form), `guidance/01-PRODUCT.md` if it describes the inline row; `.scratch/web-link-reach/spec.md` Solution paragraph mentions the dialog in the form
- [ ] Tests: component tests in both Languages for the form's button and dialog, a saved Page set joining the Documents list, Copy's "Find pages again…" prefilling the dialog; existing tests of the inline row rewritten or removed; API tests unchanged
