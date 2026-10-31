# Code review of web-link-reach (master...355424d), 2026-10-31

Two axes, run separately. Fix status is recorded per finding under "## Fixes" at the end.

## Standards

**Hard violation**
- S1. `server/api/pageSetRoutes.ts` `picker.pickFolder("Choose a folder for the Page set")` and `sessionsFolderRoutes.ts` `pickFolder("Choose a folder to keep Sessions in")`: user-facing, English only. Breaks `guidance/02-ARCHITECTURE.md` §2.3 strings ("Every user-facing string in English and Chinese") and the Language getter rule.

**Judgement calls**
- S2. `web/src/components/WebLinks.tsx`: a Page set held as a `WebLink` with `url: folder`, placeholder `reach: "under"`, a fabricated ended crawl (`state: "done", maxPages: items.length, duplicates: 0…`). Primitive Obsession / Refused Bequest; blurs Web link ("a web address") and Page set ("a folder"); forces Repeated Switches on `link.pageSet` in `withLink`, `webLinksToSend`, `namingPage`, `FoundItemRows` (×2). Suggest a discriminated union `{kind:"crawl"…} | {kind:"pageSet", folder, webLinks}`.
- S3. Mysterious Name: two `WebLink` types (shared one imported as `GivenWebLink`); `reachFields` vs `reachOfLink`; `pageSet` meaning save-panel state in `NewSessionForm` but a folder name in `FoundItemRows`.
- S4. `server/web/pageSetStore.ts`: `mainTextOf` repeats `readingOf`'s `switch (type)`; `unusedStem` duplicates `ingest.ts` `unusedName`; `inSessionsFolder` hand-rolls `startsWith(root + sep)` beside imported `isInside`; the index parsed the same way twice (`pageSetIndexSchema.parse(JSON.parse(await readFile(...)))`); `saving` names both the inner `save` parameter and the queue promise.
- S5. Shotgun Surgery: "a rendered page's id is the hash of its main text" lives in both `crawler.renderedOf` and `pageSetStore` `idOf`. One function.
- S6. `readingOf` imported from `crawls.ts` (the crawl-jobs module) into `pageSetStore.ts`; it would sit better beside the converters.
- S7. Address-rules move half done: `checkRequest` lives in `pageRenderer.ts` (so `fakePageRenderer.ts` imports the real playwright adapter module); `browserProxy.ts` and `pageRenderer.ts` import `pinnedLookup`, `nodeNetwork`, `userAgent` from `webFetcher.ts`. Move them to `addressRules.ts`.
- S8. `server/folderOpener.ts`: `darwin`/`xdg-open` branches are Speculative Generality (Windows-only app; §2.3 "Explorer | fake").
- S9. Duplicated Code in web: `pagesListed` in both `NewSessionForm` and `SavePagesDialog`; `[\\/]` path splitting in `pageSetName` and `suggestedFolder`; "click"/"clicks" plural twice in `strings/home.ts` (`reachOf`, `pagesLinkedFrom`), `reachOf` repeating `reaches.under`; `styles.css` button padding/background/border block now three times.
- S10. Comments over 120 columns (the surrounding code wraps at 120): `pageSetRoutes.ts` line 2, `crawler.ts` header, `pageRenderer.ts` header and `RenderLimits` comment, `NewSessionForm.tsx` "Starts a Session…".
- S11. Naming drift (low): glossary says avoid "Scope" for Reach, yet `ReachRule`/`reachOf` sit in `scope.ts`; `WebProblem` kind `movedOutsidePath` now reads "moved outside the link's reach".

## Spec

**Missing or partial**
- P1. No typed path for Add a Page set. Spec: "The folder is chosen with the existing Windows folder picker … or typed as a path." `AddPageSet.tsx` is picker-only.
- P2. Picker description English only (= S1). Story 14.
- P3. Q15 "the suggested folder is named after the start page's title": the input opens empty and the subfolder appears only after Browse. Also `startPageTitle` takes the first link with `ended`, which can be an added Page set.

**Not asked for**
- P4. Page sets also save non-HTML items (PDF, DOCX…) with converted text; Q18 lists only `pages/<title>.html` and `text/<title>.md`.
- P5. Small additions (defensible): "N new, M updated" line, "damaged index" refusal, reveal only for Page set folders, 429 retry on robots.txt. Browser lock-down extras serve Q9.

**Looks wrong**
- P6. Q6 "once one page on a site needed it, the rest of that crawl's pages on that site go straight to the browser": `crawler.ts` marks a site only after a render comes back readable, and only for HTML-looking addresses (disclosed in ticket 03).
- P7. Q8 "`aria-expanded="false"` on an element that is not a link and not a form control": `openToggles` also clicks a `<button>` outside a form (disclosed in ticket 02).
- P8. Default "the hint shows when … `done` with one item listed (fetched, readable or not)": `crawls.ts` also counts a failed start page, so a 404 start page shows "Nothing found under this address. Try 'Linked from this page'."
- P9. Address from the fetched-pages store's first entry: `store()` skips an existing hash, so content first found at another address is saved (Page set save, Session creation, Page set open) under the wrong address; Q19's "changed means a different id … for the same address" then compares against the wrong address; story 21 ("keep their web address") breaks when opening a Page set whose content the store first saw elsewhere.
- P10. Q19 "new links added to its Web links": on a repeated address the existing link's Reach is overwritten (newest wins; disclosed in ticket 04).

## Fixes

- S1. Fixed: the picker's descriptions are `server.folderPicker.{sessionsFolder,pageSet}` in English and Chinese; `createSessionsFolderRoutes` and `createPageSetRoutes` take the Language getter and read it at each Browse (API tests in both Languages).
- S2. Fixed: the form holds `HeldLink = CrawledLink | AddedPageSet` (`kind: "link"` with `found`, or `kind: "pageSet"` with `folder`, `webLinks`, `items`); no fabricated crawl or placeholder Reach; the switches go by `kind` through `itemsOf`, and a crawled link's ending is its own `CrawlEnding` component.
- S3. Fixed: the shared `WebLink` is imported under its own name; the form's types are `HeldLink` / `CrawledLink` / `AddedPageSet`; `reachFields` / `reachOfLink` are `heldReach` / `sentReach`; the save panel's state is `saving` (props too) and a Page set's name in `FoundItemRows` is `fromPageSet` (`folderName`).
- S4. Fixed: one `contentOf` (title, main text, words) in `server/web/reading.ts`, which `readingOf` and saving share; `unusedName(stem, used, false)` (a new `withExtension` switch) replaces `unusedStem`; the Sessions-folder check uses `isInside`; `readIndex` parses the index once; the queue is `lastSave` and the save's parameter `request`.
- S5. Fixed: `renderedPageId(html, contentType)` in `reading.ts` is the one rule; the crawler and the Page set store's `idOf` both call it.
- S6. Fixed: `readingOf` (and `contentOf`, `renderedPageId`) moved out of `crawls.ts` into `server/web/reading.ts`, the module reading originals with the converters.
- S7. Fixed: `checkRequest`, `pinnedLookup`, `userAgent` and `nodeNames` (name resolution) live in `addressRules.ts`; `fakePageRenderer.ts` no longer imports the playwright adapter, nor `pageRenderer.ts` / `browserProxy.ts` the WebFetcher; the request-check tests moved to `addressRules.test.ts`.
- S8. Fixed: `createDesktopFolderOpener` runs Explorer only.
- S9. Fixed: `anyFound(listed)` replaces both `pagesListed`; `folderName` is the one folder-name split (`suggestedFolder` uses it); `enClicks` / `zhClicks` and `enReaches` / `zhReaches` in `strings/home.ts` are used by `reachOf` and `pagesLinkedFrom`; one CSS block (and one `:disabled` block) for the form's plain buttons.
- S10. Fixed: the comments named (and `schemas.ts`'s Page set comment) rewrapped at 120 columns.
- S11. Fixed, as it was cheap: `reachOf` / `ReachRule` moved to their own `server/web/reach.ts` (tests `reach.test.ts`); `scope.ts` keeps `scopeOf`, the Under-this-address folder rule, whose name the glossary's "avoid Scope" doesn't cover (it isn't a Reach). `movedOutsidePath` renamed `movedOutsideReach` (a `WebProblem` is never saved, so no stored data changes).
- P1. Fixed: "📂 Add a Page set…" opens a row: the folder typed (Add or Enter) or chosen with Browse (added at once); Escape or Cancel closes it (component test).
- P2. Fixed with S1.
- P3. Fixed: the folder row opens prefilled with a subfolder named after the start page inside the folder holding the last Page set used (saved to or added; remembered in `localStorage`), else empty; `startPageTitle` takes the first crawled link's start page, never an added Page set's (component tests). Recorded in the spec's defaults.
- P4. Recorded in the spec ("Every ticked item is saved to a Page set…"): kept, so a Session from a Page set gets the same Documents as from the crawl.
- P5. Recorded in the spec ("Small additions…"): kept; each is small and protective.
- P6. Recorded in the spec (Q6's "needed it" means a readable render; files always fetched): kept, so a stub or login page doesn't make a whole ordinary site slow.
- P7. Recorded in the spec (a `<button>` outside a form is clicked, one in a form never): kept; it can't submit.
- P8. Fixed: `onlyStartPage` needs the one item fetched; a failed start page gets no hint (API test); the spec's default says so.
- P9. Fixed: the fetched-pages store records every final address a content was stored with (`<cacheDir>/fetched-found-at/<sha256>/`), crawls store every original (recording the address even when the content was held), opening a Page set records the index's address; the form sends each item's `address`, and Start, Page set save and (through them) open read the entry under it only when the store found that content there, else under the store's first address, so the safety rule holds (API tests: a Session, a Page set save and open, a replaced page, and an address the content was never found at). Documented in the architecture guide and the spec.
- P10. Recorded in the spec (the newest Reach wins on a repeated address): kept.
