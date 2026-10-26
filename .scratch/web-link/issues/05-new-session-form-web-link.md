# 05: The Web link in the new-Session form and the source viewer

**What to build:** Under the drop zone there's a new row: "🌐 Add pages from a link: [address] [Find pages]". It shows progress with Cancel, and the found items join the Documents list with tick boxes, sizes and "✓ already fetched / will be fetched". The list also shows the total size, with a warning above about 150,000 words. The name is suggested from the starting page's title, and Copy prefills the links. The source viewer offers "🌐 open the original page". Spec: `.scratch/web-link/spec.md` (Solution; Modules: Web form, Source viewer; settled Q6, Q15, Q20, Q22, Q25).

**Blocked by:** 03 (crawl API), 04 (create request and Copy prefill)

**Status:** ready-for-agent

- [x] Link row with a page-limit field (50 default, up to 200); several links one after another; invalid links explained before crawling
- [x] Progress "Found N pages…" with Cancel; "stopped at the limit", "This site asks not to be crawled" (with the hint to save pages and drop them in) shown
- [x] Found items in the Documents list: tick box (unreadable and failed ones unticked, with their problem), name, address, words, ✓ already fetched / will be fetched; remove a whole link's items
- [x] Total words; above ~150,000 words a warning on Start ("Claude may not read all of this; untick some pages") that still lets it go ahead
- [x] Start sends ticked items with the files; enabled when at least one file or ticked item and no crawl running
- [x] Name suggested from the starting page's title when there are no files
- [x] Copy: links prefilled in the row (Find pages again to refresh); kept web Documents listed like kept files
- [x] Source viewer: "🌐 open the original page" for a Document with an address (new tab, no referrer)
- [x] All strings in both Languages; component tests in English and Chinese; busy rule unaffected

## Comments

- 2026-10-25: Done (branch `web-link-05`). Notes:
  - **Module:** `web/src/components/WebLinks.tsx`.
    - `useWebLinks(copiedLinks)` holds the form's Web links, the row's address and page limit, the crawl being followed, and the row's problem.
    - `WebLinkRow` is the row under the drop box. `FoundItemRows` is one link's rows in the Documents list.
    - Pure helpers: `listedLinks(links, fileHashes)`, `webLinksToSend(listed)`, `tickedWords(listed)`, `firstFetchedPage(links)`.
    - `api.ts` gained `startCrawl`, `crawlEventsPath` and `cancelCrawl`.
    - Strings: `home.webLink.*`, `shell.source.openOriginal`. The client-side link problems reuse `server.web.problem`.
    - `largeCrawlWords = 150_000` is in `shared/webLinks.ts`.
  - **Following a crawl:** POST, then an `EventSource` on the events. It is closed at the first view that isn't `running`, or by Cancel's answer, whichever comes first. A stream the browser gives up on (`readyState` CLOSED, e.g. an unknown crawl after a restart) shows "Lost track of the crawl. Find the pages again.". Events and answers about any crawl other than the one followed are ignored. One crawl runs at a time: the row is disabled while it runs, and so is Start.
  - **Decisions where the spec was silent:**
    - The link and the page limit are checked in the browser before any request, with the server's words for link problems. The server's 400 is still shown if it comes. No `https://` is added to an address typed without a scheme.
    - A refused crawl adds nothing. Its refusal (the robots.txt text with the Ctrl+S hint) shows under the row, and the address stays for editing. A crawl that ends with items clears the address.
    - Finding a link the form already holds (a Copy's, or one found before) replaces that link's items in place.
    - **Same content:** an item whose content a dropped or kept file, or an earlier listed item, already has is left out of the list and of Start. It is counted in the link's header ("N pages found are already in the list, so they were left out."). This is derived on every render, so dropping a file later with a page's content hides that page too. After Copy + Find pages again, unchanged pages are therefore left out, and the kept web Documents stay.
    - **Ticks:** ticked unless failed (`id` null) or unreadable. An unreadable but fetched item can be ticked by hand; a failed one can't. The problem shown is the item's own, else "Nothing readable here; it may need a login or JavaScript.".
    - **The tag:** "✓ already fetched" when `alreadyFetched`, else **"newly fetched"** rather than the ticket's "will be fetched". By the time the list shows, every item has been fetched, and Start fetches nothing.
    - **Total:** the ticked listed items' words, with `words: null` (PDF) counted as "plus N files not counted". Dropped files aren't counted (the browser doesn't read them). The warning sits just above the form footer whenever the total is over 150,000. Start stays enabled.
    - **Copy:** the original's `webLinks` are listed under the row, each with "Find pages again" and "remove". They aren't put in the input, because there can be several. Every link held is sent as `webLinks` at Start, including Copy links not found again. Kept web Documents show "🌐 name" and their address, and are checked like kept files.
    - **Name:** suggested from the first file, else from the first fetched item of the first crawled link (its starting page, unless that failed), through `suggestSessionName`, which drops the extension.
  - **Source viewer:** `<a href={address} target="_blank" rel="noreferrer">🌐 open the original page</a>` sits under the header for a Document with an `address`. It's a link, not a button, so the busy rule's button lists are unchanged.
  - **Guides:** UI §4.4 (SourceViewer) and NewSessionForm updated.
  - **Tests:** in `NewSessionForm.test.tsx` (a fake `EventSource` the test plays views into) and `SourceViewer.test.tsx`, English and Chinese.
