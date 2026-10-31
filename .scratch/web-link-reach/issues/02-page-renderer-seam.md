# 02: The PageRenderer seam

**What to build:** The server can render one web page in the installed Microsoft Edge (else Google Chrome), run headless and locked down, and return the finished HTML. A PageRenderer seam does this: real in the app (on `playwright-core`), a fake in tests. Nothing calls it yet. Spec: `.scratch/web-link-reach/spec.md` (settled Q3, Q7, Q8, Q9; defaults on playwright-core, waiting, toggles, the kept original; Modules: PageRenderer). Decision record: `docs/adr/0008-javascript-pages-rendered-in-installed-browser.md`.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `PageRenderer`: `render(address, { signal }) → { finalUrl, html, title } | { problem } | { unavailable: true }`; one browser launched lazily per renderer session and closed on `close()` (the Crawler will hold one per crawl)
- [ ] Browser choice: `channel: "msedge"`, then `"chrome"`; neither → `unavailable`
- [ ] Lock-down: every request the browser makes is checked with the WebFetcher's address rules (http/https only, never this computer, never link-local; name resolution as the WebFetcher does), others aborted; a fresh temporary profile each launch; images, media and fonts aborted; User-Agent = the browser's own plus "Learn & Grill (personal study tool)"
- [ ] The request check is a pure function shared with the WebFetcher's rules, unit-tested with name resolution faked
- [ ] Waiting: network idle for 500 ms; then scroll to the bottom until the height hasn't grown for 1 s; open every `<details>`; click closed toggles (`aria-expanded="false"`, not a link, not a form control) until none are left or 200 clicks; never navigate away; the whole thing capped at 30 s, keeping what loaded
- [ ] Problems: timeout, navigation failure, refused address, as `WebProblem`s (reuse kinds where they fit), worded in both Languages
- [ ] Fake renderer for tests: a table of addresses → rendered HTML (or problem), plus an "unavailable" switch; wired into `createTestApp` beside the fake site, exposed for tests like `app.web`
- [ ] `AppDeps` gains `pageRenderer`; `main.ts` passes the real one
- [ ] Opt-in live test (`npm run test:live`): renders the Notion page in the spec's Problem Statement and finds more than 30 words and at least one same-site link
- [ ] Docs: `guidance/02-ARCHITECTURE.md` (stack table, the seam, the safety line at "Only the server fetches the web") and `guidance/01-PRODUCT.md` (needs Edge or Chrome to read JavaScript pages)
