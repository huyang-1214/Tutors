# 01: The WebFetcher seam and the Crawler

**What to build:** The server can crawl a Web link. A WebFetcher seam does the fetching: real in the app, a fake site in tests. A Crawler walks the pages under the link's path, respecting robots.txt, the limit, politeness and cancellation. It returns what it found: pages, linked files, failures and duplicates. There's no UI and no Session yet. Spec: `.scratch/web-link/spec.md` (Modules: WebFetcher, Crawler; settled scope, limits, politeness, refusals; defaults).

**Blocked by:** none

**Status:** ready-for-agent

- [x] WebFetcher: `get(url)` → `{ finalUrl, status, contentType, bytes }` or a fetch problem; http/https only; refuses this computer's addresses after name resolution (localhost, loopback, the machine's own addresses); private network allowed; 20 s timeout, 10 MB cap, ≤ 5 redirects; User-Agent "Learn & Grill (personal study tool)"
- [x] Real WebFetcher on Node's fetch, wired in the app like the Office exporter; a fake-site WebFetcher for tests
- [x] robots.txt: fetched first; User-agent `*` (and ours) Allow/Disallow prefix rules; a disallowed start path stops the crawl with "This site asks not to be crawled"
- [x] Scope: same scheme, host and port; path starts with the link's path (up to its last "/"); fragments dropped; relative links resolved; a redirect out of scope ends that item with its problem
- [x] Walk: breadth-first from the link, links from HTML pages only; linked supported files (by extension or content type) fetched under the same rule; limit (default 50, max 200) with "stopped at the limit"
- [x] One request at a time with a pause (1 s; injectable, 0 in tests); progress reported per item; cancellation keeps what was found
- [x] Duplicates by content hash kept once; failures (status, timeout, too large) recorded with their problem; the crawl carries on
- [x] Problems in both Languages (server strings)
- [x] Unit tests: robots.txt rules, scope and normalising, the refusal of this computer's addresses (name resolution faked); Crawler tests on a fake site covering every bullet above

## Comments

- 2026-10-25: Done (branch `web-link-01`). Everything is in `codes/server/web/`. Notes:
  - **WebProblem** (`webProblemSchema` in `shared/schemas.ts`, `type WebProblem`): a discriminated union on `kind`:
    - `invalidLink`, `notHttp`, `thisComputer`, `unreachable`
    - `timeout {seconds}`, `tooLarge {megabytes}`, `tooManyRedirects {limit}`
    - `movedOutsidePath {to}` (the address it was redirected to), `robotsDisallowed`
    - `status {status}` (an error status), `unsupportedType {contentType}` (the bare MIME type, `""` when none was sent)

    Wording: `stringsFor(language).server.web.problem(problem)` for an item, and `.refusal(problem)` for a refused crawl. `refusal` of `robotsDisallowed` is "This site asks not to be crawled. To study its pages, save them from your browser (Ctrl+S) and drop the files in." Every other refusal is worded the same as the problem.
  - **WebFetcher** (`webFetcher.ts`):
    - Interface: `interface WebFetcher { readonly limits: WebFetchLimits; get(address: string, options?: WebGetOptions): Promise<WebFetchResult> }`.
    - Result: `WebFetchResult = WebResponse | { problem: WebProblem }`, where `WebResponse = { finalUrl, status, contentType, bytes: Uint8Array }`. Tell them apart with `"problem" in result`.
    - Any status is a response, so a 404 comes back as a response. `finalUrl` has no fragment. `contentType` is the raw header, `""` when there is none.
    - Options: `WebGetOptions = { signal?: AbortSignal; checkRedirect?: (to: URL) => WebProblem | null }`. Aborting `signal` makes `get` reject with the signal's reason. `checkRedirect` is asked before each redirect is followed, after the fetcher's own refusals, and a problem it returns ends the get with that problem.
    - Limits: `defaultWebFetchLimits = { timeoutMs: 20_000, maxBytes: 10 MiB, maxRedirects: 5 }`. The timeout covers the whole get (every hop and the body). The size cap applies both to a declared `content-length` and to the streamed body.
    - Every hop is refused if its protocol isn't http/https. It is also refused if it is on this computer: `localhost`/`*.localhost`, or a name that resolves to loopback (127/8, ::1), "this host" (0/8, ::), an IPv4-mapped form of those, or any of `os.networkInterfaces()` addresses. Any one resolved address being ours is enough. Private ranges are allowed.
    - `userAgent = "Learn & Grill (personal study tool)"`.
    - Built as `createWebFetcher(network: Network, limits?)`, where `Network = { request(url, { headers, signal }): Promise<Response> /* one hop, no redirect followed */; resolve(hostname): Promise<string[]>; ownAddresses(): string[] }`. Both adapters share these rules.
    - Real adapter: `createNodeWebFetcher(limits?)` (Node's `fetch` with `redirect: "manual"`, `dns.lookup(all)`).
    - Known gap: Node's fetch resolves the name again itself, so a DNS answer that changes between the check and the connect isn't caught. That is acceptable for a personal tool; pinning it would need undici's dispatcher.
    - Fake adapter: `createFakeSiteFetcher(site?: FakeSite, limits?) → FakeSiteFetcher`.
      - `FakeSite = { pages: Record<address, FakePage>; addresses?: Record<hostname, string[]>; ownAddresses?: string[] }`. An unlisted page answers 404 `text/html`. An unlisted host resolves to 203.0.113.10.
      - `FakePage = { status?, contentType?, body?: string | Uint8Array, location?, headers?, undeclaredLength?, hang?, unreachable? }`. `hang` answers only when the get times out or is cancelled. `unreachable` throws as a refused connection does.
      - `FakeSiteFetcher` adds `site` (changeable mid-test), `requests: { url, userAgent, at }[]` and `maxInFlight`.
  - **App wiring:**
    - `AppDeps` gains `webFetcher: WebFetcher` and `crawlPauseMs?: number`. `main.ts` passes `createNodeWebFetcher()`.
    - `createTestApp` passes a fake site and `crawlPauseMs: 0`, and exposes the fake as `TestApp.web`. Tests set `app.web.site.pages["https://…"] = { … }` and read `app.web.requests`. It survives `restart()`.
    - Nothing builds a Crawler in `createApp` yet. **Ticket 03:** `createCrawler({ fetcher: deps.webFetcher, pauseMs: deps.crawlPauseMs })` once, in `createApp` (not per Sessions folder).
  - **Crawler** (`crawler.ts`):
    - `createCrawler({ fetcher, pauseMs = defaultCrawlPauseMs /* 1000 */ }): Crawler`.
    - `Crawler = { crawl(link: string, options?: CrawlOptions): Promise<CrawlResult> }`.
    - `CrawlOptions = { maxPages?: number /* default 50 (defaultMaxPages), clamped to 1–200 (maxMaxPages) */; signal?: AbortSignal; onProgress?: (p: CrawlProgress) => void }`.
    - `CrawlProgress = { found: number; fetching: string }`. It is reported before each item's fetch: the items found so far and the address now being fetched. It isn't reported for robots.txt, and nothing is reported after the last item. The result says that.
    - `CrawlResult = { end: "done" | "stoppedAtLimit" | "cancelled"; items: CrawlItem[] } | { end: "refused"; refusal: WebProblem; items: [] }`.
    - `CrawlItem`, in fetch (breadth-first) order:
      - `{ kind: "fetched"; address; finalAddress; type: DocumentType; contentType; bytes; sha256 }`
      - `{ kind: "duplicate"; address; finalAddress; type; sha256; duplicateOf /* the kept item's address */ }`
      - `{ kind: "failed"; address; type: DocumentType | null /* what the address suggests */; problem: WebProblem }`

      `address` is the link as found, normalised (resolved, no fragment, query kept). `finalAddress` is where redirects ended.
    - There is no `title` on items. **Ticket 03** gets title and words from 02's `readHtmlPage(item.bytes, charsetOfContentType(item.contentType))` and should keep `contentType` with the bytes in the store.
  - **Crawl rules and decisions where the spec was silent:**
    - The link is parsed first: not an address → refused `invalidLink`; not http/https → `notHttp`.
    - Then `<origin>/robots.txt`:
      - 2xx: parsed. Our group (`User-agent: Learn & Grill`, any case) is used if there is one, else `*`. Rules follow RFC 9309: the longest match wins, Allow wins a tie, `*`/`$` wildcards work, and the query string is part of the path.
      - 4xx: no rules.
      - 5xx or a fetch problem: the crawl is refused with that problem (`status 503`, `unreachable`, `thisComputer`…). RFC 9309 says to assume complete disallow then.
      - A disallowed start path → refused `robotsDisallowed`.
      - Other disallowed pages are left out silently, never fetched or listed.
    - Scope is strict, the start link included. `http://x.com/guide/` redirecting to `https://…` ends as a failed `movedOutsidePath {to}` item, so the form can show where it went. A redirect inside the scope into a disallowed path fails as `robotsDisallowed`.
    - **Limit:** it counts items of every kind (fetched, duplicate, failed), i.e. requests, robots.txt excluded. `stoppedAtLimit` only when addresses were still queued at the limit.
    - **Which links are followed:**
      - Only from `fetched` HTML items (a duplicate's links are its original's).
      - A queued address is skipped if an earlier item already ended there through a redirect.
      - A link whose last segment has an extension is only fetched for a Document type's extension or a server page's (`.php`, `.asp(x)`, `.jsp`, `.shtml`, `.xhtml`, `.cfm`, `.cgi`, `.do`). Images, archives and the like are never requested. Links with no extension are fetched.
    - **Type:**
      - A specific content type wins: html/xhtml, pdf, the docx/pptx/xlsx MIME types, csv, markdown.
      - Otherwise the final address's extension (a `.md` served as `text/plain` is `md`, a `.pdf` as `application/octet-stream` is `pdf`).
      - Otherwise `text/plain` is `txt`.
      - Otherwise the item fails as `unsupportedType` (an RSS feed, say).
    - Non-2xx → failed `status`.
    - Duplicates are by SHA-256 of the bytes, and the first one is kept.
    - **Pause** before every request after robots.txt. It is abortable, so a cancel during the pause ends at once. A cancel during a fetch drops that item and returns `cancelled` with the items so far.
  - **Links** (`links.ts`): `extractLinks(html: string, baseUrl: string): string[]`.
    - It started as a regex tokenizer and was switched to parse5 after 02 merged.
    - It returns every `<a href>`/`<area href>` in document order, duplicates included, resolved against the first `<base href>` (else `baseUrl`) and normalised. Non-http(s) links are dropped.
    - The Crawler decodes the page as UTF-8 for this. Hrefs are almost always ASCII, so a GBK page's links still come out right unless an href holds raw non-ASCII bytes.
  - **Scope** (`scope.ts`): `scopeOf(link: URL): { pathPrefix; contains(url: URL) }` and `normalisedAddress(href, base): string | null`. **Robots** (`robots.ts`): `parseRobots(text): { allows(pathWithQuery) }`, `allowEverything`.
  - **Tests:** `robots.test.ts`, `scope.test.ts` (scope, normalising, link extraction), `webFetcher.test.ts` (refusals with name resolution faked, redirects, timeout, cap, cancel), `crawler.test.ts` (every bullet on a fake site), `shared/strings/server.test.ts`. `webFetcher.live.test.ts` is opt-in (`npm run test:live`): it fetches example.com and was run once, passing.
