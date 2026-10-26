# 03: The crawl API and the fetched-pages store

**What to build:** The form can start a crawl, follow its progress, cancel it, and read the list of what was found. Each found item comes with its name, address, type, word count, whether it's readable, its problem if any, and whether it was already fetched. Fetched originals are kept in the cache folder by content hash, with their address and title, so Start and later crawls reuse them. Spec: `.scratch/web-link/spec.md` (Modules: Crawl API, Fetched-pages store; defaults).

**Blocked by:** 01 (Crawler), 02 (titles and word counts)

**Status:** ready-for-agent

- [ ] Fetched-pages store in the cache folder: original bytes by content hash, with address, final address, title, type; "already fetched" by hash; written atomically like the conversion cache
- [ ] Crawl API: start `{ url, maxPages }` (validated: http/https, 1–200), follow progress (events: found count, current address, done/stopped-at-limit/cancelled/refused), cancel; one result per found item `{ id (hash), name, address, type, words, readable, problem?, alreadyFetched }`
- [ ] Names: the page's title, else its first heading, else the address's last part; made safe and unique as Document names are
- [ ] A crawl belongs to no Session; finished crawls are kept in memory long enough for Start (until the app restarts)
- [ ] API-seam tests with the fake site: a full crawl's items, progress events, cancel, refusal, already-fetched on a second crawl, invalid links refused

## Comments
