# 01: The WebFetcher seam and the Crawler

**What to build:** The server can crawl a Web link. A WebFetcher seam does the fetching: real in the app, a fake site in tests. A Crawler walks the pages under the link's path, respecting robots.txt, the limit, politeness and cancellation. It returns what it found: pages, linked files, failures and duplicates. There's no UI and no Session yet. Spec: `.scratch/web-link/spec.md` (Modules: WebFetcher, Crawler; settled scope, limits, politeness, refusals; defaults).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] WebFetcher: `get(url)` → `{ finalUrl, status, contentType, bytes }` or a fetch problem; http/https only; refuses this computer's addresses after name resolution (localhost, loopback, the machine's own addresses); private network allowed; 20 s timeout, 10 MB cap, ≤ 5 redirects; User-Agent "Learn & Grill (personal study tool)"
- [ ] Real WebFetcher on Node's fetch, wired in the app like the Office exporter; a fake-site WebFetcher for tests
- [ ] robots.txt: fetched first; User-agent `*` (and ours) Allow/Disallow prefix rules; a disallowed start path stops the crawl with "This site asks not to be crawled"
- [ ] Scope: same scheme, host and port; path starts with the link's path (up to its last "/"); fragments dropped; relative links resolved; a redirect out of scope ends that item with its problem
- [ ] Walk: breadth-first from the link, links from HTML pages only; linked supported files (by extension or content type) fetched under the same rule; limit (default 50, max 200) with "stopped at the limit"
- [ ] One request at a time with a pause (1 s; injectable, 0 in tests); progress reported per item; cancellation keeps what was found
- [ ] Duplicates by content hash kept once; failures (status, timeout, too large) recorded with their problem; the crawl carries on
- [ ] Problems in both Languages (server strings)
- [ ] Unit tests: robots.txt rules, scope and normalising, the refusal of this computer's addresses (name resolution faked); Crawler tests on a fake site covering every bullet above

## Comments
