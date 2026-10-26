# Spec: Sessions from a Web link

Status: ready-for-agent

Decision record: `docs/adr/0006-web-pages-fetched-by-the-app.md`. Builds on `master` (Language Setting and Translation merged).

## Problem Statement

A Session can only be built from files the learner drops in. Much of what a learner wants to understand lives on the web: a product's documentation, a course's pages, a guide split over many pages. Today they would have to save every page by hand, one file at a time, and the saved pages carry each site's menus, headers and footers into what Claude reads. There is no way to say "study everything under this link".

## Solution

The new-Session form gains a row: **🌐 Add pages from a link: [address] [Find pages]**. The app crawls the pages on the same site under that link's path (and the supported files they link to there), shows progress ("Found 12 pages…") with Cancel, and lists what it found in the Documents list beside any dropped files: each page with a tick box, its size, and "✓ already fetched / will be fetched", plus the total size. The learner unticks what they don't want and presses Start. Each ticked page becomes one Document, named by its title, holding only the page's main text, kept as a snapshot. Lessons and Grill work exactly as with files; the Briefing still distils 5–12 Key ideas, so a large site never means more Lessons.

## User Stories

1. As a learner, I want to type a web address in the new-Session form, so that I can study a site's pages without saving them by hand.
2. As a learner, I want the app to find the pages under that address on the same site, so that I get the whole guide, not just one page.
3. As a learner, I want the crawl limited to the link's path, so that it doesn't wander into the rest of the site or other sites.
4. As a learner, I want supported files linked from those pages (PDF, Word, PowerPoint, Excel, CSV, text) under the same path fetched too, so that a guide's downloads are included.
5. As a learner, I want the crawl to stop at 50 pages by default, so that a huge site doesn't run away.
6. As a learner, I want to raise the limit up to 200 pages, so that I can take in a bigger guide when I need to.
7. As a learner, I want to be told when the crawl stopped at the limit, so that I know there was more.
8. As a learner, I want to see progress while pages are found, so that I know it's working.
9. As a learner, I want to cancel a crawl and keep the pages found so far, so that I can stop a slow crawl early.
10. As a learner, I want the found pages listed with tick boxes before I start, so that I can leave out pages I don't need.
11. As a learner, I want each page's size and the total size shown, so that I can judge how much Claude will read.
12. As a learner, I want a warning when the total is very large, so that I know Claude may not read all of it, while still being allowed to go ahead.
13. As a learner, I want pages that failed to load listed with their problem and unticked, so that I know what's missing.
14. As a learner, I want pages with nothing readable (login or JavaScript-only pages) listed as such and unticked, so that they don't add noise.
15. As a learner, I want identical pages kept once, so that the same content isn't read twice.
16. As a learner, I want the crawler to respect the site's wishes (robots.txt) and fetch politely, so that I don't burden or upset the site.
17. As a learner, I want to be told plainly when a site asks not to be crawled, and how to add pages myself instead, so that I'm not left guessing.
18. As a learner, I want to add several links and drop files in the same Session, so that I can combine sources.
19. As a learner, I want each page kept as its own Document named by its title, so that citations tell me which page a quote came from.
20. As a learner, I want only the page's main text kept, without menus, headers, footers and sidebars, so that Claude reads the content, not the site's chrome.
21. As a learner, I want the same clean-up for HTML files I drop in, so that saved pages are just as clean.
22. As a learner studying a Chinese site, I want pages in GBK or other declared encodings read correctly, so that the text isn't garbled.
23. As a learner, I want each web Document to remember its address and offer "🌐 open the original page" in the source viewer, so that I can see the page as published.
24. As a learner, I want the pages kept as a snapshot when I create the Session, so that citations always match what Claude read.
25. As a learner, I want Start to use exactly the pages I saw and ticked, without fetching again, so that nothing changes between finding and starting.
26. As a learner, I want finding the same pages again later to be quick, so that unchanged pages aren't fetched twice.
27. As a learner, I want "⧉ Copy as new session" to keep the web Documents and prefill the links, so that I can reuse them or press Find pages again for the site's latest content.
28. As a learner, I want the suggested Session name to come from the starting page's title when I only gave a link, so that the name means something.
29. As a learner, I want a site with many pages still to give 5–12 Key ideas spanning the pages, so that I don't get a Lesson per page.
30. As a learner, I want saved Lesson pages to cite web Documents with a link to their offline text and the web address shown, so that the files work offline and I know the source.
31. As a learner, I want images left out but their descriptions kept, so that the text still mentions what a picture showed.
32. As a learner, I want only http and https links accepted and links to this computer refused, so that the app can't crawl itself.
33. As a learner, I want intranet addresses allowed, so that I can study my organisation's internal wiki.
34. As a learner, I want all of this in English or Chinese following the Language Setting, so that it matches the rest of the app.
35. As a learner, I want Claude never to browse the web itself, so that what it teaches comes only from my Documents.

## Implementation Decisions

### Settled in the grilling

- Scope: same site (scheme, host and port), pages whose path starts with the link's path, found by following links in the pages; plus supported files linked from them under the same path. *(Q1, Q7)*
- Limit 50 pages by default, adjustable up to 200; "stopped at the limit" shown. *(Q2)* The limit counts every page checked, failed and duplicate ones included, so the message says how they add up: "Stopped after checking 50 pages: 31 listed, 12 the same as another, 7 failed" (review fix, 2026-10-26).
- One Document per page, named by the page's title; a snapshot, never re-fetched. *(Q3, Q4)*
- Links and dropped files mix freely; several links per Session. *(Q5)*
- "Find pages" crawls first and lists the pages with tick boxes before Start; Start uses exactly the fetched pages. *(Q6, Q16)*
- Polite crawling: robots.txt respected with no override, one request at a time with a short pause, a User-Agent naming "Learn & Grill (personal study tool)". *(Q8, Q23)*
- Plain fetch only: pages needing a login or JavaScript are listed as "nothing readable" and unticked. *(Q9)*
- The product guide's out-of-scope line becomes "Claude never searches the web itself; the learner may add pages from a link they give". *(Q10)*
- The Briefing keeps 5–12 Key ideas, choosing ideas that span pages. *(Q11)*
- Main text only (`<main>`/`<article>` when present; menus, headers, footers, sidebars, forms dropped), the title as the first heading; also for dropped HTML files. *(Q12)*
- Declared encodings honoured (HTTP header, then `<meta charset>`), UTF-8 otherwise. *(Q13)*
- Each web Document records its address; the source viewer shows "🌐 open the original page". *(Q14)*
- Total size shown; above about 150,000 words Start warns but allows. *(Q15)* The total counts the ticked pages and a Copy's kept Documents whose words the server knows (from their text); dropped files and PDFs aren't counted, and the total says how many were left out (review fix, 2026-10-26).
- Copy keeps web Documents and prefills the links. *(Q17)*
- Images dropped, alt text kept. *(Q18)*
- Only http/https; this computer's addresses refused; private network addresses allowed. *(Q19)* Link-local addresses (169.254.0.0/16, fe80::/10, where cloud servers answer with their metadata) are refused too (review fix, 2026-10-26).
- Suggested name from the starting page's title when there are no files. *(Q20)*
- Identical content kept once; failed pages listed with their problem and unticked; the crawl carries on. *(Q21)*
- Progress "Found N pages…" with Cancel, keeping what was found. *(Q22)*
- Saved Lesson citations of web Documents link to the offline text, with the address shown. *(Q24)*
- Form row under the drop zone; found pages join the Documents list. *(Q25)*

### Taken at a sensible default (change any of these)

- "The link's path" is the address up to and including its last "/": `https://x.com/guide/intro.html` crawls under `/guide/`. A last segment with no file extension names a folder: `https://x.com/docs` crawls under `/docs/`, plus `/docs` itself (review fix, 2026-10-26). The link's row tells the learner the scope ("Pages under https://x.com/docs/"). Fragments are ignored; query strings are kept as part of a page's address.
- Each fetch: 20-second timeout, at most 10 MB, at most 5 redirects; a redirect leaving the scope ends that page as "moved outside the link's path".
- Pause between requests: 1 second (0 in tests).
- "Nothing readable": a page whose main text has fewer than 30 words.
- A page's size is its main text's word count (the shared word counter, so Chinese counts characters).
- A page with no `<title>` is named by its first heading, else by its address's last part.
- The crawl runs on the server (the browser can't fetch other sites). It is a job the form follows; it belongs to no Session until Start.
- Fetched originals are kept in the app's cache folder, keyed by content hash, with their address and title, so Start and later crawls reuse them; the cache is not cleaned automatically (as today).
- Finding pages again (story 26): each address's latest content is indexed with its server's ETag / Last-Modified. A later crawl sends `If-None-Match` / `If-Modified-Since`; on 304 it reuses the stored original, with no download and no pause after, and the page is tagged "already fetched". A server that sends no validators is fetched again in full (review fix, 2026-10-26).
- When there are more than 12 Documents, the Briefing prompt gains one line asking for Key ideas that span the Documents rather than one per Document; with 12 or fewer it is unchanged.

### Modules

- **WebFetcher** (new seam, like OfficePdfExporter): `get(url) → { finalUrl, status, contentType, bytes }` or a fetch problem; enforces http/https, refuses this computer's addresses (after resolving the name), the timeout, size cap and redirect limit, and sends the User-Agent. Real (Node's http/https, connecting only to the addresses checked) in the app; a fake site (a table of addresses → responses) in tests.
- **Crawler** (new, pure apart from the WebFetcher and a clock/pause): given a link and a limit, reads robots.txt, walks pages breadth-first within scope, extracts links from HTML, fetches supported linked files, dedupes by content hash, records failures, reports progress, honours cancellation, and returns the found items (address, final address, title, type, bytes or problem).
- **HTML conversion** (existing converter): main-text extraction, title heading, image alt text, declared encoding; needs a real HTML parser as a direct dependency; the converter version is bumped so cached HTML text is rebuilt.
- **Fetched-pages store** (new, in the cache folder): keeps fetched originals by content hash with address and title; answers "already fetched" for a hash.
- **Crawl API**: start a crawl (`{ url, maxPages }`), follow its progress (events), cancel it; the result lists each found item: id (content hash), name, address, type, words, readable, problem, already fetched.
- **Session creation**: the create request also takes fetched items by id (with the name shown) beside dropped files and kept files; the Session records its Web links; each web Document gets its address from the fetched-pages store, never from the request; Ingest treats fetched items like files (same batch rules, same cache).
- **Copy prefill** also returns the Web links; kept web Documents keep their addresses.
- **Source viewer**: "🌐 open the original page" (new tab, no referrer) for a Document with an address.
- **Saved Lesson pages**: citations of web Documents show the address beside the offline-text link.
- **Web form**: the link row, progress and Cancel, the merged Documents list with tick boxes, sizes, totals and the large-crawl warning, the name suggestion, the prefilled links on Copy. All strings in both Languages.

## Testing Decisions

- Test behaviour at the highest seam: the API seam (test app) with a **fake WebFetcher** serving a small fake site (pages, links in and out of scope, a PDF, robots.txt rules, a redirect, a 404, a timeout, a GBK page, a JavaScript-only page, duplicates). This is the one new seam.
- API-seam tests: a crawl's found items, scope, limit and "stopped at the limit", robots.txt refusal, failures and "nothing readable" unticked, duplicates kept once, progress events and cancel; creating a Session from fetched items (Documents with addresses, the Session's Web links, no re-fetch at Start), mixing with dropped files; Copy keeping web Documents and prefilling links; the Briefing line above 12 Documents; saved Lesson citations with the address. Prior art: the ingest, copy, sessions and Learn-files API tests.
- Unit tests: robots.txt rules, scope and link normalising, the WebFetcher's refusal of this computer's addresses (name resolution faked), main-text extraction and encodings in the converter. Prior art: the converter tests, `lessonMarkup.test.ts`.
- Component tests (jsdom): the link row, progress and Cancel, the list with ticks, sizes, totals and warning, the name suggestion, in English and Chinese; the source viewer's original-page link. Prior art: `NewSessionForm.test.tsx`, `SourceViewer.test.tsx`.
- No live web tests in the default suite; one opt-in live test may crawl a small public page.

## Out of Scope

- Claude browsing or searching the web.
- Running pages' JavaScript (a headless browser) or logging in to sites.
- Images and diagrams from web pages (alt text only).
- Refreshing a Session's pages in place (use Copy and Find pages again).
- Crawling other sites or paths outside the link's path.
- Overriding robots.txt.
- Cleaning the cache of fetched pages.

## Further Notes

- The domain words **Web link** and **Document** (now covering fetched pages) are in `GLOSSARY.md`.
- The product guide's out-of-scope wording changes as settled in Q10.
