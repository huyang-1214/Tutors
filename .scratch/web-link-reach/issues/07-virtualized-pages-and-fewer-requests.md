# 07: Whole pages from virtualized sites, and fewer requests per crawl

**What to build:** A bug found trying the app on the spec's Notion page. The renderer kept 271 words of a page that holds about 600: the text started at "Deploy Workloads with Lakeflow Jobs", and everything above it (the exam overview, "Prerequisites / Validity / Recertification", a callout) and the content of its one toggle were missing. Spec: `.scratch/web-link-reach/spec.md` (Q8 waiting and toggles; Q9 lock-down; defaults on the hint).

**Blocked by:** none

**Status:** ready-for-agent

Diagnosis (2026-10-31):
- Notion renders its blocks in a **virtualized list**: only blocks near the viewport are in the DOM (`[data-virtual-item-slot] > [data-index]`, inside a fixed-height box with `translateY`). The renderer scrolls to the bottom, so blocks 0–19 were unmounted when the HTML was taken (the kept HTML's first block was `data-index="20"`). A toggle out of view is unmounted too, so its content never loads.
- Probe with playwright-core and Edge: at 1280×800 the page had 15 blocks mounted (233 words); after growing the viewport to the page's `scrollHeight` (repeat until it stops growing) all 34 blocks were mounted from index 0 (482 words, "Prerequisites" present). After the toggle opens the page grows again, so the viewport must grow again. In Chrome by hand, with the toggle open, `<main>` held 597 words.
- Each Notion render loads ~2000 script chunks in a fresh browser context, so a few renders in a row get HTTP 429 from Notion's Cloudflare front (seen repeatedly today; the `?pvs=65` copy of the start page came back with 0 words).

- [ ] Renderer: instead of scrolling, grow the viewport to the page's height (repeat until `scrollHeight` stops growing, at most 30,000 px tall; width unchanged), then open toggles, then grow again, repeating toggles/grow until nothing changes or the 30 s cap. Lazy content that loads on scroll still loads (it is within the viewport). Never scroll content out of view
- [ ] One browser context per render session (a crawl), not per page, so the HTTP cache serves a site's scripts after the first page: a fresh, empty profile each crawl as before (no learner sign-ins); cookies a site sets live only for that crawl. Every request still goes through the checking proxy
- [ ] The "Nothing found under this address" hint: show it for an Under-this-address crawl that ended `done` when no listed item other than the start page is readable (the start page itself fetched). A `?query` copy of the start page with nothing readable no longer hides the hint
- [ ] Spec: record the three changes under "Taken at a sensible default" (citing this ticket); ADR 0008 unchanged
- [ ] Tests: fake-seam tests where behaviour is observable (the hint; one context per session if the fake can show it); live test (`npm run test:live`, run sparingly — Notion rate-limits; wait a few minutes after a 429): the Notion page's main text includes "Prerequisites" and has more than 500 words. Report the live numbers
