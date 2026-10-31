# 01: Reach: "Linked from this page"

**What to build:** Each Web link gets a Reach: **Under this address** (today's rule, the default) or **Linked from this page**, which follows links on the same site up to 1–3 clicks away (2 by default). This runs end to end with plain fetching only (no browser yet): the Crawler, crawl API, Session creation and Copy, and the form. Spec: `.scratch/web-link-reach/spec.md` (settled Q4, Q5, Q10, Q11; defaults on stored Web links, the crawl request and the hint; Modules: Reach, Crawler, Crawl API, Session creation and Copy, Web form).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `reachOf(link, reach, clicks)`: Under this address = today's `scopeOf`; Linked from this page = same scheme, host and port, within N clicks (1–3) of the link; a page at N clicks is fetched but its links are not followed
- [ ] Crawler takes the Reach, tracks each queued address's clicks breadth-first; supported files linked from reached pages on the same site are fetched at any path (one click further, never followed); other sites never fetched; a redirect outside the Reach ends the page with its problem (wording: "moved outside the link's reach")
- [ ] Crawl request `{ url, maxPages, reach = "under", clicks? }`; the result flags an Under-this-address crawl that ended `done` with one item, for the hint
- [ ] Session Web links stored as `{ address, reach, clicks? }`; old plain strings read as `{ address, reach: "under" }`; Copy prefill returns each link's Reach
- [ ] Form: on the link row, a Reach choice (Under this address / Linked from this page) with clicks (1–3, default 2) shown for the latter; the scope line reads "Pages under …" or "Pages linked from … (2 clicks)"; hint "Nothing found under this address. Try 'Linked from this page'."; Copy prefills the Reach; strings in English and Chinese
- [ ] Docs: `guidance/02-ARCHITECTURE.md` (Session `webLinks` shape, crawl request) and `guidance/04-UI.md` (link row)
- [ ] Tests: `reachOf` unit tests; API-seam tests on a fake Notion-like site (root-level sub-pages, breadcrumbs, a link to another site) at 1, 2 and 3 clicks, files at any path, Under this address unchanged plus the hint, Copy keeping Reach, old plain-string Web links; component tests for the Reach choice, scope line and hint in both Languages
