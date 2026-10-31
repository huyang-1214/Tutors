# Research: open-source libraries for "Save pages from a link"

Status: research note (2026-10-31). Not a decision; see the recommendation at the end.

**Question:** which open-source projects could make the app's job easier or better? The job: given a Web link, collect the page and the pages under it or linked from it as clean main text (Markdown) with titles and addresses, including pages built by JavaScript, and in particular public Notion sites (`*.notion.site`) with nested sub-pages, toggles and virtualized block lists.

**App constraints** (from `codes/package.json`, ADR 0006, ADR 0008 and the spec): Node 22 and TypeScript, Windows, runs locally, no API keys or paid services, exact pinned versions, Claude never browses (the app fetches once, as a snapshot), robots.txt respected, every request checked by the WebFetcher's address rules.

**What we have today** (`codes/server/web/`): our own breadth-first crawler (`crawler.ts`) with Reach (`reach.ts`), robots.txt, a 1 s pause, one 429 retry, deduplication and the fetched-pages store. Pages with fewer than 30 words are rendered in the installed Edge or Chrome through `playwright-core` (`pageRenderer.ts`), which grows the window instead of scrolling (for Notion's virtualized list) and opens toggles. Main text comes from our own `main`/`article`/`body` heuristic plus `turndown` (`server/ingest/converters.ts`, `readHtmlPage`). Ticket 07's live run: 793 words from the test page in 9.9 s. A Notion render loads about 2000 script chunks, and a few renders in a row got HTTP 429.

Metadata (stars, latest release, licence) comes from the GitHub REST API (`api.github.com/repos/<owner>/<repo>` and `/releases/latest`), the npm registry (`npm view`) and PyPI's JSON API. It was read on 2026-10-31.

## The live check: one request to Notion's API for the test page

`notion-client@8.0.8` was downloaded with `npm pack` and its built source (`build/index.mjs`) was read; nothing was installed in the repo.

**What `notion-client` calls** (source: `notion-client@8.0.8/build/index.mjs`, https://www.npmjs.com/package/notion-client; repo https://github.com/NotionX/react-notion-x/tree/master/packages/notion-client):

- Base URL `https://app.notion.com/api/v3` by default. It was `https://www.notion.so/api/v3` until commit 6d51de5 on 2026-08-05 (https://github.com/NotionX/react-notion-x/commit/6d51de5).
- `getPage(id)` = `POST loadPageChunk` `{ pageId, limit: 100, chunkNumber: 0, cursor: { stack: [] }, verticalColumns: false }`. Then, while any block in the page's tree is missing from the result, `POST syncRecordValuesMain` `{ requests: [{ table: "block", id, version: -1 }] }`. With `fetchCollections` it also calls `POST queryCollection` for each database view. With `signFileUrls` (on by default) it also calls `POST getSignedFileUrls`. All are POSTs.
- No token needed for public pages: `token_v2` is sent as a cookie only if `authToken` is given. The README says: "you can optionally pass an authToken to access private notion resources". It also calls the client "Robust TypeScript client for the unofficial Notion API" (https://github.com/NotionX/react-notion-x/blob/master/packages/notion-client/readme.md).
- The page tree comes from `notion-utils`' `getPageContentBlockIds`. It walks `content` recursively, so it includes toggle children, callout children and table rows. It stops at a child `page` or `collection_view_page` block: the sub-page block, with its title, is kept, but its content is not. To get sub-pages you call `getPage` once per sub-page, or use `notion-utils`' `getAllPagesInSpace(rootPageId, spaceId, getPage, { concurrency = 4, maxDepth })`, which finds child `page` blocks in each result and queues them (source: `notion-utils@8.0.8/build/index.js`).
- Retries: `defaultMaxRetries = 3` on `[408, 429, 500, …]`. Commit aa97e87 (2026-08-08) says that "once a client trips a rate limit, Notion applies a fixed cooldown", so on a 429 the client waits "60s plus jitter" (https://github.com/NotionX/react-notion-x/commit/aa97e87). The default User-Agent is `notion-client (+https://github.com/NotionX/react-notion-x)`.

**robots.txt** (one GET each): `https://hilarious-bath-01d.notion.site/robots.txt` is `User-agent: * / Allow: /`. `https://app.notion.com/robots.txt` allows `/` and disallows only `/invite/`, `/templates/search?query=*`, `/experiment/*`, `/lp/webinars/`, `/_vercel/insights/view` and `/embed/*`. So `/api/v3/*` is not disallowed for `*`.

**The one request**: `POST https://app.notion.com/api/v3/loadPageChunk`, exactly as `getPageRaw` sends it, with no token, for page `31741e81-b4cb-80a4-800a-c260d09bad64`. Script and response: `C:\Users\yanga\AppData\Local\Temp\claude\c--Projects-Tutors\de683aa1-23d2-498f-901e-e5e09125ddf9\scratchpad\research\scripts\onefetch.mjs` and `...\research\loadPageChunk.json`. The response was analysed offline with `...\research\scripts\analyse.mjs`.

| Asked | Result |
|---|---|
| Status | **200**, `application/json`, 110,601 bytes, 250 ms, no Retry-After |
| Page's blocks | **Yes.** 54 block records. The root `page` "Databricks Certified Data Engineer Associate" lists 41 top-level content ids, and all 41 came back: callouts, headers, text, 17 bulleted list items, a table with 8 rows, dividers. "Prerequisites" is present. About 475 words of block titles before the toggle's children (table cells not counted). The virtualized list doesn't matter here: the API returns the blocks, not a viewport. |
| Sub-page ids | **Yes.** 8 child `page` blocks with ids and titles: "Section 1: Databricks Intelligence Platform" … "Section 7: Governance and Security", and "Archive: November 2025 Curriculum (replaced 4 May 2026)". Also the parent page record "Databricks Data Engineering Certification - Study Guide" (the breadcrumb). The renderer's live test found 9 links on the site, which is the same 8 + 1. No inline page mentions; 6 hyperlinks to databricks.com (another site). |
| Toggle children | **Ids only.** The `toggle` block "What changed from the November 2025 curriculum" lists 5 child ids, but their records are not in this chunk. `getPage` fetches them with one `syncRecordValuesMain` call (its `fetchMissingBlocks` loop). That second call was **not** made, to keep to one request, so the toggle's content is verified only from the source. |
| Record shape | Each record is doubly nested: `{ spaceId, value: { value: {…block…}, role } }`. That is the change `notion-utils`' `getBlockValue` handles ("Add tests for doubly-nested block values", v7.8.0, 2026-02-14: https://github.com/NotionX/react-notion-x/releases/tag/v7.8.0). |

So with `notion-client` the whole test site (root + 8 sub-pages) costs about 9 `loadPageChunk` + a few `syncRecordValuesMain` POSTs of 100 KB of JSON each. One browser render of one page asks for about 2000 script chunks (ticket 07).

## Comparison

| Candidate | What it is | Language / runtime | Fits our Node process? | Licence | Latest release | Stars | Local, no paid service? | Notion sub-pages and toggles / JS rendering | robots.txt | Rate limits |
|---|---|---|---|---|---|---|---|---|---|---|
| **notion-client** (+ notion-utils, notion-types) | Client for Notion's unofficial `api/v3` | TypeScript, Node ≥ 18 | Yes; deps `ofetch`, `p-map` | MIT | 8.0.8, 2026-09-03 | 5.4k (react-notion-x) | Yes, no token for public pages | Blocks, toggle children, sub-page ids from JSON; no JS needed | Not handled (`/api/v3` allowed by Notion's robots.txt) | Notion's: 429 then ~60 s cooldown; client retries 3× |
| **notion-x-to-md** | recordMap → Markdown | TypeScript | Yes (needs notion-client; `tweet-to-md` dep) | MIT | 8.0.8, 2026-09-03 | (same repo) | Yes, "no API key needed" | Toggles as `<details>`, sub-pages as `[title](/id)` links | n/a | n/a (tweet blocks fetch Twitter) |
| **notion-to-md** | Official API blocks → Markdown | TypeScript | Yes, with `@notionhq/client` | MIT (GitHub) / ISC (npm) | 3.1.9, 2025-05-12 (4.0.0-alpha.7) | 1.7k | **No**: integration token, page shared with it | Via official API only | n/a | Official API: 3 req/s |
| **notion-exporter** | Drives Notion's own Markdown/CSV export | TypeScript, Node ≥ 22 | Yes | MIT | 0.9.1, 2026-10-23 | 191 | **No**: needs `token_v2` + `file_token` cookies (a login) | Notion's export | n/a | Notion's |
| **Notion's own export** | Web-app Export (Markdown/HTML/PDF, include subpages) | — | No (manual) | Proprietary | — | — | Needs Full access to the page | Full fidelity | n/a | — |
| **loconotion** | Public Notion page → static site | Python, Selenium + ChromeDriver | No | **None in repo** | No releases; last commit 2023-11-30 | 855 | Yes | Sub-pages and nested toggles, by rendering | Not stated | Not stated |
| **Crawlee** | Crawler framework (HTTP, Cheerio, JSDOM, Playwright, Puppeteer) | TypeScript, Node ≥ 22.13 | Yes, but large | Apache-2.0 | 3.18.2, 2026-09-29 | 26.3k | Yes | General JS rendering; nothing Notion-specific | `respectRobotsTxtFile` (opt-in) | `maxRequestsPerMinute`, `sameDomainDelaySecs`, `maxConcurrency` |
| **Crawl4AI** | Crawler → LLM-ready Markdown | Python ≥ 3.10, Playwright; Docker server | No (Python or a local service) | Apache-2.0 **+ attribution requirement** | 0.9.5, 2026-10-14 | 86.6k | Yes (self-run); optional paid cloud | `virtual_scroll_config`, `scan_full_page`, BFS deep crawl | `check_robots_txt` (default False) | `mean_delay`, `semaphore_count` |
| **Firecrawl** | Crawl/scrape API → Markdown | TypeScript service + Playwright, Redis, RabbitMQ, PostgreSQL (Docker Compose) | No (a service stack) | AGPL-3.0 (SDKs MIT) | v2.11.0, 2026-06-19 | 197k | Self-host yes (Docker); cloud needs key | Playwright service; nothing Notion-specific | "By default, Firecrawl respects robots.txt" | Cloud plans; self-host your own |
| **Jina Reader** | URL → Markdown (r.jina.ai) | TypeScript, Puppeteer + headless Chrome; Docker | No (a service) | Apache-2.0 | No releases; last commit 2026-05-22 | 12.2k | Self-host yes (Docker); r.jina.ai is Jina's cloud | Headless Chrome; `x-wait-for-selector` | Optional "Respect robots.txt" | r.jina.ai: 20 RPM without key |
| **Mozilla Readability** | Main-text extraction from a DOM | JavaScript, needs a DOM (jsdom) | Yes | Apache-2.0 | 0.6.0, 2025-03-03 | 11.5k | Yes | Extraction only, no fetching | n/a | n/a |
| **Defuddle** | Main-text extraction → HTML or Markdown; Readability alternative | TypeScript, any DOM (linkedom, jsdom) | Yes | MIT | 0.19.6, 2026-10-24 | 9.8k | Yes | Extraction only | n/a | n/a |
| **Trafilatura** | Main text + metadata extraction, crawling | Python ≥ 3.10 | No | Apache-2.0 (GPLv3+ before 1.8.0) | 2.3.1, 2026-10-06 | 7.0k | Yes | "works on raw HTML"; no JS | Spider follows the Robots Exclusion Standard | "waiting between requests on the same host" |

## Notion-specific candidates

### notion-client / notion-utils (react-notion-x)

- **What:** a TypeScript client for Notion's unofficial `api/v3`, the interface Notion's own apps use. `getPage(id)` returns a `recordMap` of blocks, collections and signed URLs. The endpoints and the tree walk are described in the live check above. Sources: https://github.com/NotionX/react-notion-x/blob/master/packages/notion-client/readme.md; `notion-client@8.0.8` and `notion-utils@8.0.8` source.
- **Runtime fit:** pure TypeScript and `fetch` (`ofetch`). "compatible with server-side V8 contexts such as Node.js" (README); `engines: node >= 18` (npm). It fits in-process. Requests could go through our WebFetcher instead of `ofetch`. Only `loadPageChunk` and `syncRecordValuesMain` are needed, and their bodies are shown above.
- **Licence:** MIT (npm; GitHub API `license.spdx_id`).
- **Maintenance:** 8.0.8 on 2026-09-03, 5,439 stars, last push 2026-10-18 (GitHub API). Active, with several releases a month in 2026 (https://github.com/NotionX/react-notion-x/releases).
- **Works locally, without paid services:** yes. The live request above needed no token.
- **Notion sub-pages and toggles:** sub-page ids and titles come from child `page` blocks. Toggle children come from `content` (fetched with `syncRecordValuesMain` when missing). Virtualization doesn't apply. Synced blocks (`transclusion_reference_pointer`) and aliases are followed too. Databases come through `queryCollection`.
- **robots.txt and politeness:** the library reads no robots.txt. `app.notion.com/robots.txt` does not disallow `/api/v3`. `getPage` runs `getCollectionData` with `concurrency = 3` and `getAllPagesInSpace` with `concurrency = 4` by default; we would run one at a time, with our pause.
- **Rate limits:** Notion answers 429 and, per the maintainer, applies "a fixed cooldown" (commit aa97e87). The client waits 60 s plus jitter, up to 3 retries.
- **Risks:**
  - *Unofficial interface.* Notion documents only the official API (https://developers.notion.com). This one changed in 2026: the record shape became doubly nested (handled in v7.8.0, 2026-02-14), and the host moved from `www.notion.so` to `app.notion.com` (commit 6d51de5, 2026-08-05). Each time the library needed a release; a pinned copy would break silently until updated.
  - *Terms.* I could not read Notion's Terms of Use from a primary source in this session: `www.notion.com/notion/terms` redirects to `app.notion.com/notion/terms`, itself a JavaScript-rendered Notion page. **Whether automated use of `api/v3` is allowed is unverified**; check it before building on it.
  - *Public pages only.* A page that isn't public returns an error (notion-client's retry comments say Notion uses `400` for "private or missing pages").

### notion-x-to-md (same repo)

- **What:** "Converts a Notion page to Markdown. Very useful for LLMs." It takes `notion-client`'s `recordMap`, and its features include "free; no API key needed" (https://github.com/NotionX/react-notion-x/tree/master/packages/notion-x-to-md). npm `notion-x-to-md@8.0.8`, MIT, 2026-09-03.
- **How it handles our cases** (source `build/notion-page-to-markdown-*.mjs`): the root page becomes `# Title` and its children. A child page becomes a link `[icon title](/<id>)`, not inlined. A toggle becomes `<details><summary>…</summary>…</details>`. Tables, callouts and synced blocks are covered.
- **Caveat:** `tweet` blocks call `getTweet(id)` from `tweet-to-md`, a request to Twitter outside our WebFetcher's checks. We would need to guard that, or write our own short recordMap → Markdown (or → HTML) instead.

### notion-to-md (souvikinator)

- **What:** Markdown from the **official** Notion API. The README says: "Before getting started, create an integration and find the token". Usage is `new Client({ auth: "your integration token" })` (https://github.com/souvikinator/notion-to-md). It has a `separateChildPage` option for child pages.
- **Fit:** TypeScript, in-process, but the official API only reads pages shared with an integration. Notion's docs say "the page must be manually shared with the connection", and requests for unshared pages "respond with an error" (https://developers.notion.com/docs/authorization). **It can't read someone else's public `notion.site`**, so it doesn't fit, and it needs a token.
- **Maintenance:** npm latest 3.1.9 (GitHub release 2025-05-12), `4.0.0-alpha.7` on the `alpha` tag; 1,742 stars. npm says ISC and GitHub says MIT.
- **Rate limits:** the official API allows "180 requests per minute (an average of 3 per second)", with 429 `rate_limited` and Retry-After (https://developers.notion.com/reference/request-limits).

### notion-exporter (yannbolliger)

- **What:** "relies on the export feature of Notion's web-app". It needs the `token_v2` and `file_token` cookies, copied from a logged-in browser (https://github.com/yannbolliger/notion-exporter). 0.9.1 (2026-10-23), MIT, Node ≥ 22, 191 stars.
- **Fit:** no. It needs the learner's sign-in, which the spec puts out of scope (pages behind a login, the learner's profile), and Q9 forbids using the learner's sign-ins.

### Notion's own export

- Markdown & CSV, HTML or PDF, with "Include subpages". A guest needs "`Full access` to the page or database to see and use the export option" (https://www.notion.com/help/export-your-content). A visitor of someone else's public site can't count on it. Q3 already rejected "export and drop in" as leaving the common case unsolved; nothing here changes that.

### loconotion

- **What:** "a Python script that parses a Notion.so public page (alongside all of its subpages) and generates a lightweight, customizable static site". It supports "Toggle blocks (nested ones too!)" and uses ChromeDriver with an installed Chrome (https://github.com/leoncvlt/loconotion).
- **Fit:** no. It is Python and Selenium; it has **no licence file** (GitHub API: no licence); no releases; last commit 2023-11-30. Its approach (render, open toggles) is what our PageRenderer already does.

## General candidates

### Crawlee (apify/crawlee)

- **What:** a Node crawler framework with HTTP, Cheerio, JSDOM, Playwright and Puppeteer crawlers, request queues, storage, proxy rotation and "human-like fingerprints" (https://github.com/apify/crawlee). "Crawlee requires Node.js 22.13 or higher" (README). Apache-2.0, v3.18.2 (2026-09-29), 26.3k stars.
- **Fit:** in-process TypeScript, but heavy. `@crawlee/playwright` alone pulls in `cheerio`, `jquery`, `ml-matrix`, `ml-logistic-regression`, `@crawlee/browser-pool` and more (npm). By default it "stores data to `./storage`". The README says to `npm install crawlee playwright`, and `launcher` defaults to `require("playwright").chromium`. `launchOptions` accepts `channel`, so Edge through `playwright-core` is possible but not the documented path (https://crawlee.dev/js/api/playwright-crawler/interface/PlaywrightLaunchContext).
- **JS / Notion:** general rendering only. The window growing, the toggle opening and our address-checking proxy would all still be ours to write.
- **robots.txt:** `respectRobotsTxtFile`: "If set to `true`, the crawler will automatically try to fetch the robots.txt file for each domain" (opt-in) (https://crawlee.dev/js/api/basic-crawler/interface/BasicCrawlerOptions).
- **Rate limits:** `maxRequestsPerMinute` (default `Infinity`), `sameDomainDelaySecs` (default 0), `maxConcurrency`, `maxRequestsPerCrawl`, `maxCrawlDepth` (same page).
- **Verdict:** it would replace about 420 lines of `crawler.ts` that already do Reach, robots, the 429 retry, deduplication, the 304 shortcut and the store. It would add a large dependency tree and its own storage and browser management, which would have to be bent to our proxy and lock-down. No gain.

### Crawl4AI (unclecode/crawl4ai)

- **What:** "turns any website into clean, LLM-ready Markdown". It has deep crawls (BFS, DFS, best-first), `scan_full_page` scrolling, "Fit Markdown" filters, and a Docker server (https://github.com/unclecode/crawl4ai). Python ≥ 3.10, 0.9.5 (2026-10-14, PyPI), 86.6k stars.
- **Licence:** Apache-2.0 **with an added "Attribution Requirement"**: all distributions or public uses "must include the following attribution", for example in an About or Credits section (https://github.com/unclecode/crawl4ai/blob/main/LICENSE).
- **Fit:** needs Python and its own Playwright browsers in-process, or a local Docker server. That adds a second runtime to a Node app on Windows. A hosted cloud also exists ("1,000 credits every month").
- **JS / Notion:** `virtual_scroll_config` ("Configuration for handling virtualized scrolling on sites like Twitter/Instagram", needs a `container_selector`) is aimed at virtualized lists like Notion's. It scrolls, though, where we grow the window, and it doesn't click toggles. Nothing Notion-specific.
- **robots.txt:** `check_robots_txt`, default `False` (https://docs.crawl4ai.com/api/parameters/). **Politeness:** `mean_delay` 0.1 s, `max_range` 0.3 s and `semaphore_count` 5 for `arun_many`. Faster than our one page at a time with a 1 s pause.

### Firecrawl (firecrawl/firecrawl)

- **What:** "The API to search, scrape, and interact with the web at scale". Open source and hosted (https://github.com/firecrawl/firecrawl). 197k stars, release v2.11.0 (2026-06-19), daily pushes.
- **Licence:** "primarily licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). The SDKs and some UI components are licensed under the MIT License" (README).
- **Self-hosting:** Docker Compose "runs the Firecrawl API and workers, Playwright, Redis, RabbitMQ, NuQ PostgreSQL, and FoundationDB services" (https://github.com/firecrawl/firecrawl/blob/main/SELF_HOST.md). "Scraping: bundled Playwright with basic fetch fallback"; Fire-engine is separate. The cloud version "includes additional features" (README, "Open Source vs Cloud").
- **Fit:** no. A five-service Docker stack for a local study app, an AGPL server, and the cloud needs an API key and costs money.
- **robots.txt:** "By default, Firecrawl respects robots.txt directives" (README).

### Jina Reader (jina-ai/reader)

- **What:** "converts any URL to an LLM-friendly input with `https://r.jina.ai/https://your.url`". SPAs work "Thanks to Puppeteer and headless Chrome". The Markdown comes from readability and turndown (https://github.com/jina-ai/reader). Apache-2.0, 12.2k stars, no GitHub releases, last commit 2026-05-22.
- **Fit:** `r.jina.ai` is Jina's cloud service. Using it would break ADR 0006's "the app fetches", and the page would reach a third party. The open-source branch "runs in stateless … mode", self-hosted with Docker. It is a service, not a library.
- **Rate limits:** r.jina.ai allows 20 RPM without an API key and 500 RPM with a free or paid key (https://jina.ai/reader). **robots.txt:** an optional "Respect robots.txt" setting (same page).

### Mozilla Readability

- **What:** Firefox Reader View's main-text extractor. "you must create a new `Readability` object from a DOM document object". In Node, "we rely on external libraries like jsdom" (https://github.com/mozilla/readability). Apache-2.0, `@mozilla/readability@0.6.0` (2025-03-03; the previous release was 2023-12), 11.5k stars.
- **Fit:** in-process, but it needs a DOM (we parse with `parse5`; `jsdom` is already a devDependency) and outputs HTML, so we would still use turndown. The README recommends a sanitizer such as DOMPurify for untrusted input.
- **Relevance:** it could replace our `main`/`article`/`body` heuristic for ordinary sites. It is not needed for Notion: our heuristic reads `<main>`, and the renderer's live test got 793 words.

### Defuddle (kepano/defuddle)

- **What:** "takes a URL or HTML, finds the main content, and returns cleaned HTML or Markdown". It "can be used as a replacement for Mozilla Readability" and was built for Obsidian Web Clipper. `defuddle/node` accepts a `Document` from "JSDOM, linkedom, happy-dom" (https://github.com/kepano/defuddle). MIT, 0.19.6 (2026-10-24), 9.8k stars; deps `commander`, `mathml-to-latex`.
- **Fit:** in-process TypeScript, Markdown output built in, actively maintained. The likeliest drop-in if we ever want better main text on ordinary sites. Pre-1.0, so pin exactly.

### Trafilatura (adbar/trafilatura)

- **What:** a "Python package and command-line tool" for main text, metadata and crawling, with TXT and Markdown output (https://github.com/adbar/trafilatura). Apache-2.0 ("Versions prior to v1.8.0 are under GPLv3+"), 2.3.1 (2026-10-06, PyPI), 7.0k stars.
- **JS:** "Trafilatura works on raw HTML. If a page uses JavaScript to render its content, render it first with a browser automation library" (https://trafilatura.readthedocs.io/en/latest/troubleshooting.html).
- **robots.txt:** "The spider module implements politeness rules as defined by the Robots Exclusion Standard" (https://trafilatura.readthedocs.io/en/latest/crawls.html).
- **Fit:** no. It is Python, and it does nothing for JavaScript pages.

### Playwright-based crawlers in general

Our PageRenderer already is one: `playwright-core` with the installed Edge or Chrome, no browser download, a checking proxy, and CDP request blocking that keeps the HTTP cache. None of the frameworks above handles Notion's virtualized list and toggles better out of the box. Crawl4AI's `virtual_scroll_config` comes closest, and it scrolls, which ticket 07 found drops the top of Notion's list.

## Recommendation

**Keep our crawler and the PageRenderer. Adopt no general crawling framework. Consider adding a Notion fast path in front of the browser, as an accelerator and not a replacement. That would need a decision recorded against Q3.**

1. **General crawling: keep ours.** Crawlee, Crawl4AI, Firecrawl and Jina either need Python or a service stack, or they would replace code that already does Reach, robots.txt, the 429 retry, deduplication, the 304 shortcut, Page-set storage and the address-checking lock-down. ADR 0006/0008's "the app fetches once" and Q9's lock-down would have to be re-imposed on any of them. Firecrawl (AGPL, five services) and r.jina.ai (third-party cloud) conflict with the constraints outright.
2. **Main text: optional and measured.** If main text on ordinary sites disappoints, **Defuddle** (MIT, TypeScript, Markdown out) is the candidate to try against our `readHtmlPage` on a small fixture set, and Readability (with turndown) is the fallback choice. Nothing in this research shows our heuristic failing; this is not urgent.
3. **Notion: the evidence partly changes Q3.** Q3 and ADR 0008 rejected "a Notion-only reader" as "tied to one site's unofficial interface", and the spec's Out of Scope lists "A Notion-specific reader or Notion's API". The live request shows the interface works for a public `*.notion.site` page without a token. In 250 ms and one 110 KB POST it returned every top-level block (with "Prerequisites"), all 8 sub-page ids with titles, the parent, and the toggle's child ids. That is about 1–2 POSTs per page against ~2000 script requests per first browser render, which is what tripped Notion's 429 in ticket 07. It also removes the virtualization and toggle problem entirely, and the text is exact rather than scraped.
   - **What it would look like:** for a `*.notion.site` link (or a page whose shell names a Notion page id), ask `loadPageChunk` and then `syncRecordValuesMain` for missing ids through our WebFetcher (its address rules, robots.txt for `app.notion.com`, the pause, one request at a time). Turn the record map into HTML or Markdown, our own or with `notion-x-to-md` minus tweets. Give each page its site address (`https://<site>.notion.site/<Title>-<id>`) and queue child `page` ids as Linked-from-this-page clicks. **Fall back to the browser render** whenever the API answers anything unexpected, so a Notion change degrades to today's behaviour, not to a failure. Depending on `notion-client` is optional: only two POST bodies are needed, and writing them ourselves avoids `ofetch`, its concurrency defaults and its 60 s retries.
   - **Trade-offs against the ADRs and spec:**
     - It still fits ADR 0006: the app fetches once, as a snapshot.
     - It amends ADR 0008 and Q3: it needs a new ADR, and "Notion's API" leaves Out of Scope.
     - The "original" kept in a Page set would be JSON or generated HTML, not the page as fetched (spec Q18 says `pages/<title>.html` is "each page as fetched, as rendered for JavaScript pages").
     - Duplicate and "already fetched" checks would hash the generated main text, as for rendered pages.
     - The interface has already changed twice in 2026 (doubly-nested records in February, the API host moving to `app.notion.com` in August).
     - Notion's Terms on automated use of `api/v3` are **unverified**.
     - A 429 means a ~60 s cooldown.
   - **If the team doesn't want a second Notion-specific path,** keeping the browser-only design remains defensible. Ticket 07's live run got 793 words in 9.9 s. The cost is the 429 risk on multi-page Notion crawls, which a longer pause between rendered pages on the same site could reduce without any new dependency.

## Sources

- notion-client README: https://github.com/NotionX/react-notion-x/blob/master/packages/notion-client/readme.md ; npm: https://www.npmjs.com/package/notion-client ; releases: https://github.com/NotionX/react-notion-x/releases ; commits 6d51de5, 28d3192, aa97e87 under https://github.com/NotionX/react-notion-x/commit/
- notion-x-to-md: https://github.com/NotionX/react-notion-x/tree/master/packages/notion-x-to-md ; https://www.npmjs.com/package/notion-x-to-md
- notion-to-md: https://github.com/souvikinator/notion-to-md
- notion-exporter: https://github.com/yannbolliger/notion-exporter
- loconotion: https://github.com/leoncvlt/loconotion
- Notion official API: https://developers.notion.com/reference/request-limits ; https://developers.notion.com/docs/authorization
- Notion export: https://www.notion.com/help/export-your-content
- robots.txt: https://hilarious-bath-01d.notion.site/robots.txt ; https://app.notion.com/robots.txt
- Crawlee: https://github.com/apify/crawlee ; https://crawlee.dev/js/api/basic-crawler/interface/BasicCrawlerOptions ; https://crawlee.dev/js/api/playwright-crawler/interface/PlaywrightLaunchContext
- Crawl4AI: https://github.com/unclecode/crawl4ai ; https://github.com/unclecode/crawl4ai/blob/main/LICENSE ; https://docs.crawl4ai.com/api/parameters/ ; https://pypi.org/project/crawl4ai/
- Firecrawl: https://github.com/firecrawl/firecrawl ; https://github.com/firecrawl/firecrawl/blob/main/SELF_HOST.md
- Jina Reader: https://github.com/jina-ai/reader ; https://jina.ai/reader
- Mozilla Readability: https://github.com/mozilla/readability ; https://www.npmjs.com/package/@mozilla/readability
- Defuddle: https://github.com/kepano/defuddle ; https://www.npmjs.com/package/defuddle
- Trafilatura: https://github.com/adbar/trafilatura ; https://trafilatura.readthedocs.io/en/latest/crawls.html ; https://trafilatura.readthedocs.io/en/latest/troubleshooting.html ; https://pypi.org/project/trafilatura/
