# 05: Start a Session from a Page set

**What to build:** The new-Session form gets "📂 Add a Page set…". The Page set's pages join the Documents list with tick boxes, sizes and their addresses, and nothing is fetched. At Start, the ticked pages are copied into the Session's `docs/` as fetched pages are now, and the Session records the Page set's Web links (with Reach), so Copy can find the pages again from the site. Spec: `.scratch/web-link-reach/spec.md` (settled Q17; defaults on adding a Page set; Modules: PageSetStore, Page set API, Web form).

**Blocked by:** 04 (the Page set format and PageSetStore)

**Status:** ready-for-agent

- [ ] PageSetStore `open(folder)`: reads `page-set.json`, puts each page's original into the fetched-pages store (by hash, with address and title), returns the Web links and the pages as found items; a listed page whose file is gone comes back as "missing from the Page set", unticked; a hand-edited file is taken as it is now; a folder without a readable `page-set.json` is refused ("This folder isn't a Page set")
- [ ] API: `POST /api/page-sets/open { folder }` → `{ webLinks, items: FoundItem[] }`; the folder picker from 04
- [ ] Session creation takes the items through the existing `fetchedItems[]` path, so each Document gets its address from the fetched-pages store; the Page set's Web links are passed as the Session's `webLinks`
- [ ] Form: "📂 Add a Page set…" beside the link row; its pages join the Documents list with "from Page set <folder name>"; the total size and large-total warning count them; the name is suggested from the first Web link's start page title when there are no files
- [ ] Strings in English and Chinese
- [ ] Docs: `guidance/02-ARCHITECTURE.md` (open endpoint), `guidance/04-UI.md` (Add a Page set)
- [ ] Tests: API-seam open (items with addresses, missing file, refusal), creating a Session from Page set items with no request to the fake site, Copy of that Session prefilling its Web links with Reach; component tests for "📂 Add a Page set…" in both Languages
