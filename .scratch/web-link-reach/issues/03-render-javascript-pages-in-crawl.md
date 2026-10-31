# 03: Crawls render pages built by JavaScript

**What to build:** When a page's plain fetch has nothing readable, the crawl renders it with the PageRenderer and keeps the finished page. Once one page on a site needed rendering, the rest of that crawl's pages on that site are rendered straight away. Progress says so, and a missing browser is explained. After this, the Notion link in the spec's Problem Statement gives its text and, with Linked from this page, its sub-pages. Spec: `.scratch/web-link-reach/spec.md` (settled Q6, Q7, Q12, Q13; defaults on hashing and the still-unreadable page; Modules: Crawler, Crawl API, Web form).

**Blocked by:** 02 (PageRenderer)

**Status:** ready-for-agent

- [ ] Crawler decides readability as it goes (main text via the existing HTML conversion, fewer than 30 words = nothing readable) and falls back to the PageRenderer for that page; remembers per site (origin) that rendering is needed for the rest of the crawl
- [ ] A cached original with nothing readable is rendered again rather than reused on 304; rendered pages skip the ETag/Last-Modified shortcut
- [ ] Rendered pages: links extracted from the rendered HTML; the id is SHA-256 of the main text, used for duplicates, "already fetched" and the fetched-pages store; the stored bytes are the rendered HTML as `text/html; charset=utf-8`
- [ ] A rendered page still under 30 words stays "nothing readable"; a rendered page counts once toward the limit; the pause applies before a render as before a fetch; cancel closes the browser
- [ ] No browser found: the crawl carries on; unreadable pages stay "nothing readable" and the result carries a note, shown as "Install Microsoft Edge or Google Chrome to read pages like this."
- [ ] Progress carries `rendering`; the form shows "Found 12 pages… (reading with the browser, this is slower)"; strings in English and Chinese
- [ ] Settling (added after 02 found Notion never goes network-quiet, so every render took the full 30 s): the renderer also treats the page as settled once its body text hasn't changed for 1.5 s after the load event, whichever of that and network idle comes first; then scrolling and toggles as now, still within 30 s. Live test: the Notion page renders in well under 30 s
- [ ] Rate limits (added after 02 hit Notion's Cloudflare 429s): a plain fetch or render answered 429 waits the response's Retry-After (seconds or date; 10 s if absent; at most 60 s, cancellable) and is retried once; a second 429 lists the page as failed with its status, and the crawl carries on
- [ ] Tests at the API seam with the fake site and fake renderer: fallback on one page then straight to rendering for its site, other sites unaffected; cached unreadable original rendered again; identical shells not reported as duplicates of each other; unchanged rendered page "already fetched"; no browser → note; progress `rendering`; a Session started from rendered pages has their text as Documents. Component tests for the progress wording and note in both Languages
