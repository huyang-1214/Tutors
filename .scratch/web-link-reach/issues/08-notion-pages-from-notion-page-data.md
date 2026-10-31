# 08: Notion pages read from Notion's page data

**What to build:** A `*.notion.site` page is read first from Notion's page data, not the browser: its blocks (text, headings, lists, to-dos, quotes, callouts, code, tables, dividers, equations, bookmarks, toggles with their contents, column layouts) become the page's HTML, which goes through the usual main-text reading; its sub-pages (page blocks and links to pages on the same site) are its links, one click further, so Reach, the page limit, Page sets and "already fetched" work unchanged. When the data route fails or its format has changed, the page is rendered in the browser as now. Spec: `.scratch/web-link-reach/spec.md` (settled Q22); ADR `docs/adr/0009-notion-pages-read-from-notion-page-data.md`; research and the one live request: `.scratch/web-link-reach/research-crawling-libraries.md`.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] A NotionPages seam (like WebFetcher and PageRenderer): `read(address, { signal }) → { finalUrl, html, title, links } | { problem } | { unsupported }`; real adapter on Notion's public endpoints (the host and request shape `notion-client` uses today; pin `notion-client` exactly if you use it, else a small reader of our own — your call, say why), every request through the WebFetcher's address rules and User-Agent; a fake in tests
- [ ] Page id from the address (the trailing 32 hex characters); the page's blocks loaded with as few requests as possible (the chunk, then the missing children such as toggle contents, in batches); a cap on blocks per page so a huge page can't run away
- [ ] Blocks to HTML: the page title as `<h1>`, block types listed above; unknown block types keep their plain text if any; inline marks (bold, italic, code, links); links to Notion pages on the same site become `https://<site>/<id>` addresses
- [ ] Crawler: for an address on a `*.notion.site` site, try NotionPages first; on `unsupported` or a problem other than 429, fall back to the PageRenderer for that page (and remember per crawl if the data route is down for the site); the pause and the 429 back-off apply to its requests; robots.txt read as for any site; the page's id for "already fetched" and Page sets follows the rendered-page rule (hash of the main text)
- [ ] Progress wording unchanged unless the browser is used
- [ ] Docs: `guidance/02-ARCHITECTURE.md` (the seam, the crawler order, the safety line), `guidance/01-PRODUCT.md` if it names how Notion pages are read
- [ ] Tests: unit tests for blocks → HTML (each block type, toggles' children, sub-page links, unknown types); crawler/API-seam tests with the fake (Notion site read without the browser, sub-pages found with Linked from this page at 1 and 2 clicks, fallback to the browser on a format change, 429 back-off); opt-in live test (`npm run test:live`, gentle: one page and at most two requests) on the spec's Notion page: "Prerequisites" present, more than 500 words, at least 7 sub-page links. Report the live numbers
