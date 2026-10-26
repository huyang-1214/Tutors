# 03: The crawl API and the fetched-pages store

**What to build:** The form can start a crawl, follow its progress, cancel it, and read the list of what was found. Each found item comes with its name, address, type, word count, whether it's readable, its problem if any, and whether it was already fetched. Fetched originals are kept in the cache folder by content hash, with their address and title, so Start and later crawls reuse them. Spec: `.scratch/web-link/spec.md` (Modules: Crawl API, Fetched-pages store; defaults).

**Blocked by:** 01 (Crawler), 02 (titles and word counts)

**Status:** ready-for-agent

- [x] Fetched-pages store in the cache folder: original bytes by content hash, with address, final address, title, type; "already fetched" by hash; written atomically like the conversion cache
- [x] Crawl API: start `{ url, maxPages }` (validated: http/https, 1–200), follow progress (events: found count, current address, done/stopped-at-limit/cancelled/refused), cancel; one result per found item `{ id (hash), name, address, type, words, readable, problem?, alreadyFetched }`
- [x] Names: the page's title, else its first heading, else the address's last part; made safe and unique as Document names are
- [x] A crawl belongs to no Session; finished crawls are kept in memory long enough for Start (until the app restarts)
- [x] API-seam tests with the fake site: a full crawl's items, progress events, cancel, refusal, already-fetched on a second crawl, invalid links refused

## Comments

- 2026-10-25: Done (branch `web-link-03`). Notes:
  - **Routes** (`server/api/crawlRoutes.ts`, mounted on the outer app in `server/app.ts` beside the Settings routes, so they work whichever Sessions folder is open):
    - `POST /api/crawls` body `{ url, maxPages? }` (`crawlRequestSchema`; `maxPages` an integer 1–200, default 50) → 201 with the running `CrawlView`. A link that isn't an address or isn't http/https → 400 `{ error }` worded in the Language (`WebLinkError`, the same words as the refusal). A bad `maxPages` or body → 400 "Invalid request.". A link on this computer is not refused here (that needs name resolution): the crawl ends `refused` with "Addresses on this computer can't be fetched.".
    - `GET /api/crawls/:id` → `CrawlView`. `GET /api/crawls/:id/events` → SSE, each event a whole `CrawlView`: first the view now, then one per progress report, and last the ended view, after which the server ends the stream. `POST /api/crawls/:id/cancel` → waits for the crawl to stop and answers with the ended view (a finished crawl answers with how it ended). Unknown id → 404 (`CrawlNotFoundError`), also for any id from before a restart.
  - **Views** (`crawlViewSchema`, `type CrawlView` in `shared/schemas.ts`), a union on `state`, all with `{ id, url, maxPages }`:
    - `running`: `found` (items so far, duplicates and failures included, as the Crawler counts) and `fetching` (the address being fetched; null while robots.txt is read).
    - `done` | `stoppedAtLimit` | `cancelled`: `items: FoundItem[]`.
    - `refused`: `refusal`, worded (`server.web.refusal`), e.g. the robots.txt text with the Ctrl+S hint. A crawl the app itself failed on also ends `refused`, with `server.web.crawlFailed`.
    - Problems and refusals are worded when the view is read, so they follow a Language change.
  - **FoundItem** (`foundItemSchema`): `{ id: string | null, name, address, type: DocumentType | null, words: number | null, readable, problem?: string, alreadyFetched }`. Decisions where the spec was silent:
    - Duplicates are left out of `items` (Ingest would refuse the same content twice anyway); their content is listed once, at the first item.
    - A failed item has `id: null`, `words: null`, `readable: false`, `alreadyFetched: false`, its worded `problem`, and a name from its address (not made unique). Only fetched items take unique names.
    - `address` is the **final** address (after redirects) for a fetched item; the address as linked for a failed one. The store keeps both.
    - `words`: HTML from `readHtmlPage`; TXT/MD `countWords` of the UTF-8 text; DOCX/PPTX/XLSX/CSV `countWords(convertToText(...))`; PDF `null` (the server reads no PDF text). Ticket 05's total must treat `null` as unknown.
    - `readable`: HTML needs ≥ 30 words (`minReadableWords` in the new `shared/webLinks.ts`, which also holds `defaultMaxPages`/`maxMaxPages`, moved from crawler.ts so the form can use them). Any other file needs a word (a PDF only bytes). A file that fails to convert is unreadable with 0 words.
    - Names: title (whitespace collapsed), else first heading (via `readHtmlPage`'s `title`), else the address's last path segment, decoded (`/guide/` → `guide`, the host for the root). `/` and `\` in a title become `-`. The stem is cut to 100 characters, then the type's extension is added unless the name already has it ("The water cycle.html", "page.php.html"). Made safe and unique with `safeDocumentName`/`unusedName`, now exported from `server/ingest/ingest.ts`. `extensionOf(type)` was added to `shared/fileTypes.ts`.
  - **Fetched-pages store** (`server/web/fetchedPages.ts`): `createFetchedPagesStore(cacheDir)`, built once in `createApp`. The folder is `<cacheDir>/fetched/<sha256>/` with `original` (the bytes) and `meta.json` (`fetchedPageSchema`: `{ sha256, address, finalAddress, title, type, contentType, fetchedAt }`), written last in a temp folder renamed into place. It has `has(sha256)`, `read(sha256) → { page, bytes } | null` (null for anything that isn't a 64-hex hash, so an id from a request can't reach outside), and `store(page, bytes)`. The first entry for a content is kept: a later crawl finding it at another address doesn't change it. The crawl stores every fetched original when it ends (also when cancelled), before the ended view is shown. `alreadyFetched` = the store had the hash before this crawl.
  - **Ticket 04:** `createApp` has `fetchedPages`. Pass it into `openSessionsFolder` → the store/Ingest. For each `{ id, name, address }`, `fetchedPages.read(id)` (null → refuse) gives the bytes and `page.contentType`. Set `DroppedDocument.charset = charsetOfContentType(page.contentType)`. The crawl jobs (`server/web/crawls.ts`, `createCrawls({ crawler, fetchedPages, language })`) aren't needed at Start: the store alone has what Start needs, even after a restart. The architecture guide isn't updated yet for the crawl routes and the store; ticket 04 owns that.
  - **Ticket 05:** to follow a crawl, POST, then open the events stream with the returned id. Stop at the first view whose `state !== "running"`. Cancel with POST `/cancel`.
  - Tests: `server/api/crawls.test.ts` (API seam, fake site) and `server/web/fetchedPages.test.ts`. Under heavy machine load, a few slow unrelated API tests (reviewLessons, finalRounds…) sometimes time out at 5 s, on the base commit too.
