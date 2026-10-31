# Spec: Web link Reach, pages built by JavaScript, and Page sets

Status: ready-for-agent

Decision record: `docs/adr/0008-javascript-pages-rendered-in-installed-browser.md` (partly supersedes 0006). Builds on the Web link feature (`.scratch/web-link/spec.md`), which is merged.

## Problem Statement

A learner gives the new-Session form a public Notion page (`https://hilarious-bath-01d.notion.site/Databricks-Certified-Data-Engineer-Associate-31741e81b4cb80a4800ac260d09bad64`) and gets one item, "Notion.html, 0 words, Nothing readable here; it may need a login or JavaScript". Two limits of the Web link feature meet here:

1. A plain fetch of a Notion page returns a 20 KB shell with no text and no links; two scripts build the page in the browser. Pages that only render with JavaScript were left out of reach on purpose (ADR 0006).
2. "Under the link" means under its address's path. Notion, and many wikis, don't nest addresses: a Notion sub-page lives at the site root (`/Some-Subpage-<id>`), so even a rendered page's sub-pages would be out of scope.

Separately, found pages only reach a folder when a Session is started. A learner who wants to keep a site's pages for later (to build Sessions from them again without crawling, which with rendering can take minutes) has no way to save them on their own.

## Solution

Each Web link gets a **Reach**: **Under this address** (today's rule, still the default) or **Linked from this page**, following links on the same site up to 1–3 clicks away (2 by default). Pages whose plain fetch has nothing readable are rendered in the installed Microsoft Edge (else Google Chrome), run headless and locked down, and the finished page is kept as the Document. Lessons and Grill are unchanged: the Briefing still distils 5–12 Key ideas across all Documents.

Found pages are saved as a **Page set**: a folder the learner picks, outside any Sessions folder, holding each page as fetched, its main text and an index of addresses and titles. "💾 Save pages from a link…", on the Welcome page and in the new-Session form (where the inline link row was), opens the link row in a dialog that ends in Save; in the form, the Page set saved then joins the Documents list, so every web page in a Session is also kept in a Page set *(Q21)*. Saving into the same Page set again adds and updates pages and never deletes. A new Session takes a Page set's pages with "📂 Add a Page set…", keeping their addresses, without fetching.

## User Stories

1. As a learner, I want to choose per link whether to take the pages under its address or the pages it links to, so that I can study a Notion page and its sub-pages.
2. As a learner, I want to choose how many clicks away (1–3) "Linked from this page" goes, so that I can take in a page's children, or their children too.
3. As a learner, I want "Under this address" to stay the default, so that docs sites with a full sidebar don't fill the limit with half the site.
4. As a learner, I want to be told when "Under this address" found only the start page, with a hint to try "Linked from this page", so that I know what to change.
5. As a learner, I want only the link's own site followed, so that a page's links to other sites don't pull in unrelated pages; I add those as their own links.
6. As a learner, I want pages built by JavaScript read as I see them in my browser, so that Notion and similar sites give me their text.
7. As a learner, I want long pages scrolled to the end and closed toggles opened before they're kept, so that content loaded on scroll or hidden behind ▸ is included.
8. As a learner, I want the browser used only when a plain fetch finds nothing readable, so that ordinary sites stay quick.
9. As a learner, I want to be told to install Microsoft Edge or Google Chrome when neither is found, so that I know why a JavaScript page stayed unreadable.
10. As a learner, I want the browser to never use my own sign-ins and never reach this computer, so that a page I crawl can't act as me or attack the app.
11. As a learner, I want progress to say when pages are read with the browser, so that I know why the crawl is slower.
12. As a learner, I want an unchanged rendered page to show "✓ already fetched" and not be stored twice, and identical pages kept once, so that rendering doesn't break the existing checks.
13. As a learner, I want Copy to keep each link's Reach, so that finding pages again works the same way.
14. As a learner, I want all new wording in English and Chinese, following the Language Setting.
15. As a learner, I want to save the pages I ticked to a folder I pick, without starting a Session, so that I can build Sessions from them later without crawling again.
16. As a learner, I want to save pages from a link straight from the Welcome page, so that I can collect a site's pages before deciding what to study.
17. As a learner, I want the saved folder readable without the app (pages as HTML, their text as Markdown, an index), so that the pages are mine to keep.
18. As a learner, I want saving the same link into the same folder again to add new pages and update changed ones without deleting any, so that I can refresh a Page set from the site's latest content.
19. As a learner, I want to be stopped from saving into a folder that holds other things, so that pages aren't scattered among my files.
20. As a learner, I want to add a Page set to a new Session and tick which pages to take, so that I can rebuild Lessons and Grill from saved pages.
21. As a learner, I want pages from a Page set to keep their web address, so that "🌐 open the original page" and citations still work.
22. As a learner, I want a Session made from a Page set to remember its Web links, so that Copy can still find the pages again from the site.

## Implementation Decisions

### Settled in the grilling (2026-10-31)

- The problem was JavaScript rendering plus path scope, not the limit. *(Q1)*
- Lessons and Grill unchanged; Briefing still 5–12 Key ideas spanning the Documents. *(Q2)*
- JavaScript pages rendered in the installed Edge/Chrome, headless; new ADR 0008 partly supersedes 0006. Not a Notion-only reader; not "export and drop in". *(Q3)*
- Reach per Web link: **Under this address** or **Linked from this page (N clicks)**, N 1–3, default 2. The page limit (50, up to 200) still caps both. *(Q4)*
- Other sites never followed, in either Reach. *(Q5)*
- Render only when needed: plain fetch first; a page with nothing readable (fewer than 30 words of main text) is rendered; once one page on a site needed it, the rest of that crawl's pages on that site go straight to the browser. A cached original with nothing readable is rendered again, not reused. *(Q6)*
- Edge first, then Chrome. Neither found: the crawl still runs, JavaScript pages stay "nothing readable" with "install Microsoft Edge or Google Chrome to read pages like this"; not checked before Start (unlike Office). *(Q7)*
- Waiting: until the page stops loading, then scroll to the bottom until it stops growing; give up after 30 s and keep what loaded. Open every `<details>` and click closed toggles open (`aria-expanded="false"` on an element that is not a link and not a form control); never click links or anything that navigates away. *(Q8)*
- Locked down: every request the browser makes is checked with the WebFetcher's rules (http/https only, never this computer, never link-local), others blocked; a fresh empty profile each time (no cookies, no sign-ins); images, media and fonts not downloaded; robots.txt and the one-page-at-a-time pause as now; User-Agent is the browser's own plus "Learn & Grill (personal study tool)". *(Q9)*
- Linked from this page: same site = same scheme, host and port (subdomains differ); breadth-first by clicks; supported files linked from reached pages on the same site are fetched at any path, count as one click further, never followed; parents (Notion breadcrumbs) can appear and are unticked by the learner as usual; Copy keeps each link's Reach. *(Q10)*
- The term is **Reach** (avoid scope, depth, crawl mode); default Under this address, with the "only the start page" hint. *(Q11)*
- Rendered pages are rendered fresh every crawl (no ETag/Last-Modified shortcut: the shell's validators say nothing about the content). Duplicates and "already fetched" for rendered pages compare the main text, not the raw HTML. *(Q12)*
- Progress: "Found 12 pages… (reading with the browser, this is slower)" once rendering starts; Cancel as now; a rendered page counts once toward the limit. *(Q13)*
- Found pages can be saved without creating a Session. *(Q14)*
- They are saved as a **Page set** in a folder the learner picks, never in a Sessions folder (which holds only Sessions); the suggested folder is named after the start page's title. *(Q15)*
- Two entry points: "💾 Save ticked pages to a folder…" beside Start once pages are listed in the new-Session form, and "💾 Save pages from a link…" on the Welcome page opening the link row in a dialog that ends in "Save to a folder…". Finding a link and starting a Session stays one step. *(Q16)*
- The new-Session form gets "📂 Add a Page set…" beside the link row: its pages join the Documents list (ticks, sizes, addresses kept), nothing is fetched; at Start the ticked pages are copied into the Session's `docs/` as now; the Session records the Page set's Web links (with Reach) for Copy. Dropping a Page set's files in still works but loses addresses. *(Q17)*
- Folder layout: `page-set.json` (the Web links with Reach; per page its file, address, title, words, saved-on date), `pages/<title>.html` (each page as fetched, as rendered for JavaScript pages), `text/<title>.md` (its main text). Only ticked pages are saved; a repeated title gets " (2)". *(Q18)*
- Saving into an existing Page set: new pages added, changed pages replaced, pages not found or not ticked this time kept, new links added to its Web links. A non-empty folder that isn't a Page set is refused. *(Q19)*
- The Welcome page entry sits below the Mode cards. *(Q20)*
- **Amends Q16 (2026-10-31, after trying the app):** the inline link row leaves the new-Session form. In its place the form has the same "💾 Save pages from a link…" button as the Welcome page, opening the same dialog; once saved, the new Page set joins the form as if added with "📂 Add a Page set…". So every web page in a Session is also kept in a Page set, and "find and start without saving" goes away. Copy keeps its web Documents; each prefilled Web link offers "Find pages again…", opening the dialog filled with that link and its Reach. *(Q21)*
- **Notion data path (2026-10-31, after `.scratch/web-link-reach/research-crawling-libraries.md`):** a `*.notion.site` page is read first from Notion's page data (unofficial `loadPageChunk` / `syncRecordValues`, as `notion-client` uses), turned into HTML for the usual main-text reading, its sub-pages as its links (one click further); the browser renderer is the fallback when that fails or its format changed. Pause, 429 back-off and robots.txt as for any page. Decision record: ADR 0009, partly superseding Q3's rejection of a Notion-only reader. *(Q22)*
- **Reach chosen for the link (amends Q11's default):** while the address is typed, Reach switches to Linked from this page for a `*.notion.site` address or any address whose path doesn't end in "/" (the learner can change it back); the "only the start page" hint becomes a button "Find linked pages instead" that crawls the same link again with Linked from this page. *(Q23)*
- **Page sets inside Sessions folders (amends Q15):** a Page set may be a subfolder of a Sessions folder; the home page recognises a folder holding `page-set.json` as a Page set and leaves it out of the Sessions list (not "damaged"). Still refused: a listed Sessions folder itself, and any folder inside a Session's folder. *(Q24)*

### Taken at a sensible default (change any of these)

- The browser is driven with `playwright-core` (no bundled browser download) through `channel: "msedge"`, then `"chrome"`. One browser is launched per crawl, lazily on the first page that needs it, and closed when the crawl ends or is cancelled; one page at a time.
- "Stops loading" means no network requests for 500 ms, or the body text unchanged for 1.5 s after the load event, whichever comes first (a Notion page never goes network-quiet). A 429 answer waits its Retry-After (10 s if absent, at most 60 s) and is retried once. The 30 s cap covers load, growing and toggles together.
- "Scroll to the bottom" (Q8) is done by growing the browser's window instead, its width unchanged, to the page's height (the page's, or that of a box at least half the window tall that scrolls on its own, as Notion's does), repeated until the page hasn't grown for 1 s, at most 30,000 px tall; then toggles are opened and the window grown again, round after round, until nothing changes or the 30 s cap. Nothing is scrolled out of view: a page that keeps only the blocks in view (Notion's virtualized list) would otherwise drop its top before it is kept, and a toggle out of view never loads its content; lazy content still loads, being in view. A page that grows with the window (a box 100vh tall below a header) stops the growing. *(ticket 07)*
- "A fresh empty profile each time" (Q9) is one fresh profile and one browser context per crawl, not per page: the HTTP cache then serves a site's scripts after its first page (a Notion page asks for ~2000, and a few renders in a row were rate-limited), and cookies a site sets live only for that crawl. Still no learner sign-ins, and every request still goes through the checking proxy. Images, media, fonts and navigations away are refused over the browser's own protocol, as Playwright's routes would turn the HTTP cache off. *(ticket 07)*
- Toggle opening repeats until no closed toggle is left or the 30 s cap, at most 200 clicks a page, so nested toggles open too.
- The kept original is the rendered page's HTML (`document.documentElement.outerHTML`), stored as `text/html; charset=utf-8` with its address and title; it goes through the existing main-text conversion like any page.
- A rendered page whose main text is still under 30 words stays "nothing readable" (a login page, say).
- The browser's own navigation to a page that redirects out of the Reach ends that page as "moved outside the link's path" ("moved outside the link's reach" in the wording), as for a plain fetch.
- Content hash for a rendered page: SHA-256 of its main text (the shared word counter's input), so a page whose markup changes but text doesn't is "already fetched". It is the page's id in the fetched-pages store, as a plain page's byte hash is; the stored bytes are still the rendered HTML.
- The Session's Web links are stored as `{ address, reach: "under" | "linked", clicks? }`. A stored plain string (Sessions made before this) reads as `{ address, reach: "under" }`.
- The crawl request becomes `{ url, maxPages, reach, clicks? }`; `reach` defaults to `"under"`.
- The "only the start page" hint shows when an Under-this-address crawl ends `done` with the start page fetched (readable or not) and no other listed item readable, so a `?query` copy of the start page with nothing readable (or a page that failed) doesn't hide it; a start page that failed (a 404, say) gets no hint, as Linked from this page would find nothing more from it. *(review P8, fixed; ticket 07)*
- Saving touches no Session, so it is allowed while Claude is working. The Welcome dialog has the same progress and Cancel as the form.
- The folder is chosen with the existing Windows folder picker (description "Choose a folder for the Page set") or typed as a path. A folder that doesn't exist yet is created.
- Saving reads the originals from the fetched-pages store by id, so it never fetches. Page sets are identified by their `page-set.json`; "changed" means a different id (content hash) for the same address.
- File names: the page's title made safe for Windows (the same rule as Document names), `.html` / `.md`; a page already in the Page set keeps its file names when replaced.
- Adding a Page set: the server reads `page-set.json`, puts each page's original into the fetched-pages store (by its hash, with address and title), and returns the pages as found items, so Session creation takes them through the existing `fetchedItems[]` path. A listed page whose file is gone is shown as "missing from the Page set", unticked; a file edited by hand is taken as it is now. A folder without a readable `page-set.json` is refused ("This folder isn't a Page set").
- After saving, the form or dialog says "Saved 12 pages to D:\…\Databricks Certified Data Engineer Associate" with "📂 Open folder".
- The suggested folder: the folder row opens with a subfolder named after the first crawled link's start page (never an added Page set's page) inside the folder holding the last Page set used (saved to or added, remembered in this browser), else empty; a folder chosen with Browse gets that subfolder unless it is already named so. *(Q15; review P3)*
- "📂 Add a Page set…" opens a row like Save's: the folder typed (Add, or Enter) or chosen with Browse, which adds it at once. *(review P1, fixed)*
- A page keeps the address it was found or saved at. The fetched-pages store keeps one entry per content, so it also records every address a content was found at (`fetched-found-at`); Start, saving and opening a Page set take the address the form showed only when the store found that content there, else the store's first, so the address still never comes from the request unchecked. "Changed" (Q19) compares that address's page. *(review P9, fixed)*
- Every ticked item is saved to a Page set, not only pages: a PDF, DOCX, TXT… is kept in `pages/` under its own extension, with its converted text in `text/<name>.md` (none for a PDF, whose text the server doesn't read), so a Session from the Page set gets the same Documents as from the crawl. *(review P4)*
- Small additions: the saved message adds "N new, M updated; the Page set's other pages are kept" when saving into a Page set already there; a `page-set.json` that can't be read refuses the save (nothing is overwritten); "📂 Open folder" opens only a folder holding a `page-set.json` (Explorer would run a program given in its place); robots.txt is asked once more after a 429, like a page. *(review P5)*
- "Once one page on a site needed it" means a render there gave something readable: a short stub or a login page on an ordinary site doesn't send the rest of the crawl to the slower browser. Only addresses an HTML type is suggested for (no extension, a page's, `.html`) go straight to the browser; files are always fetched. *(Q6; review P6)*
- "Not a form control" for toggles: a `<button>` inside a `<form>` is never clicked (it could submit), one outside any form is, as it can't submit and many toggles are buttons. *(Q8; review P7)*
- Saving a Web link already in the Page set again replaces its Reach with the newest one (the one just used to find the pages), so finding them again from the Page set works as last time. *(Q19; review P10)*

### Modules

- **PageRenderer** (new seam, like WebFetcher): `render(address, { signal }) → { finalUrl, html, title } | { problem }`, or `unavailable` when no browser is found. Enforces the lock-down rules (request checking with the WebFetcher's address rules, fresh profile, blocked resource types, User-Agent), the waiting, growing the window (in place of scrolling, ticket 07) and toggles, and the 30 s cap. Real adapter on `playwright-core` with Edge/Chrome; a fake in tests (a table of addresses → rendered HTML, plus "unavailable").
- **Reach** (`reach.ts`, beside `scope.ts` / `shared/webLinks.ts`): `reachOf(link, reach, clicks)` answering, for an address and the clicks taken to find it, whether it may be fetched and whether its links may be followed.
- **Crawler**: takes the Reach; tracks each queued address's clicks; decides readability as it goes (main text via the existing HTML conversion) to fall back to the PageRenderer; remembers per site that rendering is needed; for rendered pages, skips the 304 shortcut and hashes the main text; extracts links from the rendered HTML; reports progress with a `rendering` flag.
- **Crawl API**: the request takes `reach` and `clicks`; progress carries `rendering`; the result says when no browser was found and when Under this address found only the start page.
- **Session creation and Copy**: Web links stored with their Reach; Copy prefill returns them.
- **Web form**: the Reach choice and clicks on the link row, the progress wording, the hint, the missing-browser note; the link row's scope line reads "Pages under …" or "Pages linked from … (2 clicks)". All strings in both Languages.
- **PageSetStore** (new): `save(folder, { webLinks, pages: [{ id, name }] })` → what was added, replaced and kept, or a refusal; `open(folder)` → the Web links and pages (each stored into the fetched-pages store) or a refusal. Reads and writes only inside the chosen folder; writes atomically like the other stores.
- **Page set API**: `POST /api/page-sets/save { folder, webLinks, items: [{ id, name }] }`, `POST /api/page-sets/open { folder }` → `{ webLinks, items: FoundItem[] }`, `POST /api/page-sets/browse` → `{ folder | null }`, `POST /api/page-sets/reveal { folder }` (opens it in Explorer).
- **Web form**: "💾 Save ticked pages to a folder…", "📂 Add a Page set…", the saved message; **Welcome page**: "💾 Save pages from a link…" and its dialog (the link row component reused).
- **Docs**: `guidance/02-ARCHITECTURE.md` (the PageRenderer, the browser dependency, the safety line at "Only the server fetches the web", the PageSetStore and API), `guidance/04-UI.md` (the link row, Save, Add a Page set, the Welcome entry), `guidance/01-PRODUCT.md` (stack/requirements mention Edge or Chrome; Page sets).

## Testing Decisions

- Highest seam as before: the API seam (test app) with the fake WebFetcher **and a fake PageRenderer**. The fake site gains a Notion-like site: identical shells at the root path, whose rendered HTML holds text and root-level links to sub-pages, breadcrumbs back to the parent, and a link to another site.
- API-seam tests: Linked from this page at 1, 2 and 3 clicks; other sites never fetched; files at any path on the site, not followed; Under this address unchanged, with the "only the start page" hint; fallback to rendering on nothing readable and straight to rendering for the rest of the site; a cached unreadable original rendered again; rendered duplicates and "already fetched" by main text; no browser → "nothing readable" with the install note; progress `rendering`; Copy keeping Reach; old Sessions' plain-string Web links.
- Unit tests: `reachOf`; the PageRenderer's request check (this computer, link-local, non-http refused; name resolution faked) as a pure function the real adapter calls.
- Component tests (jsdom): the Reach choice and clicks, scope line, progress wording, hint, missing-browser note, in English and Chinese. Prior art: `NewSessionForm.test.tsx`.
- API-seam tests for Page sets (a temporary folder): saving ticked pages (layout, `page-set.json`, file names, " (2)"); saving again (added, replaced, kept, links merged); refusing a non-empty non-Page-set folder; opening a Page set (items with addresses, a missing file, a non-Page-set folder refused); creating a Session from Page set items with no request to the fake site; Copy of that Session prefilling its Web links with Reach.
- Component tests: Save beside Start, the saved message, "📂 Add a Page set…" joining the Documents list, the Welcome page entry and dialog, in both Languages.
- One opt-in live test (`npm run test:live`) renders the Notion page above with the real adapter and checks it has more than 30 words and at least one same-site link.

## Out of Scope

- Pages behind a login, and using the learner's own browser profile.
- Following links to other sites.
- Images, diagrams and screenshots from rendered pages (alt text only, as now).
- Notion's official API (needs a token) and Notion databases (`collection_view`); public pages are read from Notion's page data since Q22.
- More than 3 clicks; changing the page limit.
- Lessons or Key ideas per page.
- Page sets inside a Sessions folder, or a Session started but not yet given Directions.
- Deleting pages from a Page set in the app (the learner deletes files themselves), or keeping a Page set in step with Sessions made from it.

## Further Notes

- `GLOSSARY.md` now has **Reach** and **Page set**, and **Web link** refers to Reach.
- ADR 0006 carries a "partly superseded by 0008" line.
