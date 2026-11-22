# 2. Architecture, data and API

## 2.1 Stack

| Part | Choice |
|---|---|
| Runtime | Node ≥22, TypeScript ~6 (strict), ES modules, one `package.json` in `codes/` |
| Server | Hono 4 on `@hono/node-server`, run with `tsx` |
| Web | React 19 + Vite 8, plain CSS (one `styles.css`), KaTeX for maths |
| Claude | `@anthropic-ai/claude-agent-sdk` **0.3.307** (pin it: options below were verified on it) |
| Validation | zod 4 everywhere a value crosses a boundary (disk, API, Claude replies) |
| Converters | `mammoth` + `turndown` (DOCX, HTML), `parse5` (HTML main text), `jszip` + `fast-xml-parser` (PPTX), `exceljs` (XLSX), hand-written CSV parser |
| PDF text | `unpdf` 1.8.1 (a serverless build of pdf.js, pure JavaScript, no worker or canvas): a PDF's text layer, for the Visual numbers check only |
| Visuals | hand-written SVG and HTML (`shared/visualRenderer.ts`); no drawing library |
| Office export | PowerShell script driving Word/PowerPoint through COM |
| JavaScript pages | `playwright-core` **1.64.1** driving the installed Microsoft Edge, else Google Chrome (`channel: "msedge"`, then `"chrome"`), headless; no browser of its own is ever downloaded (ADR 0008) |
| Tests | Vitest 5 (+ jsdom, Testing Library for a few components) |
| Lint/format | ESLint 10 + typescript-eslint + react-hooks, Prettier (`printWidth: 120`) |

`package.json` scripts:

```
start      vite build && tsx server/main.ts          # serves built web app, opens browser
dev        concurrently "tsx watch server/main.ts --dev" "vite --open"
dev:fake   same, with --fake-claude (canned replies, no tokens)
test       vitest run            test:live  vitest run --config vitest.live.config.ts
lint       eslint .   format  prettier --write .   typecheck  tsc --noEmit
```

`start.bat` (double-click): `cd /d "%~dp0"`, `npm install` if no `node_modules`, then `npm start`.

Server port **4317** on `127.0.0.1`. Vite dev server proxies `/api` there. Production build goes to `codes/dist/web` and the server serves it (SPA fallback to `index.html`).

tsconfig worth copying: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`, `moduleResolution: Bundler`, `jsx: react-jsx`. ESLint rules: `no-explicit-any`, `consistent-type-imports`, `explicit-module-boundary-types`, unused vars with `^_` ignored.

## 2.2 Folder tree

```
<repo>/
  settings.json              # the Sessions folders list, the Quiz length, the Grill question formats, the Text size, the Model, the Effort and the Model list (gitignored); the Language isn't saved
  sessions/                  # default Sessions folder (gitignored)
  codes/
    package.json  start.bat  vite.config.ts  vitest.config.ts  vitest.live.config.ts
    scripts/export-pdf.ps1   # Office → PDF, read-only, via COM
    cache/                   # conversion cache (gitignored)
    shared/                  # used by server AND web
      schemas.ts             # every zod schema; types are z.infer'd, never hand-written
      sessionName.ts         # name rules + suggestions
      fileTypes.ts  locations.ts  ports.ts  toClaudeJsonSchema.ts
      grillLimits.ts         # maxHints=3, running statuses, isQuestionClosed, wasQuestionMissed, isChoiceQuestion
                             # (saved), isShownChoiceQuestion (from a Session view), optionsAt, grillAsShown
      questionFormats.ts     # allowedFormatsAt: the format-per-Level rule (Single choice only at Levels 1–2 unless it is the only format)
      modes.ts               # mode names, command-type map per mode, isBriefingEditable
      lessonProgress.ts      # isQuizAnswerCorrect, isLessonDone, pickNextIdea, learn file paths
      lessonMarkup.ts        # safe light-Markdown + KaTeX renderer (web and saved files); plainText
      visualChecks.ts        # the Visual checks (pure): schema, shape, labels, sources, numbers; withoutBadVisuals
      visualRenderer.ts      # renderVisual: a Visual as HTML (table, SVG chart or diagram), web and saved files
      words.ts               # countWords: a Han character is one word, any other run of non-spaces one; hasHan;
                             # countLabelWords (a Han character is half a word: the Visual label limits only)
      webLinks.ts            # defaultMaxPages=50, maxMaxPages=200, minReadableWords=30, largeCrawlWords;
                             # reaches ("under" | "linked"), defaultClicks=2, maxClicks=3;
                             # the one http/https check (isWebAddress, parseWebLink), urlExtension, scopeFolderOf
      translations.ts        # Translations (ADR 0005): each unit's Language and versions, the overlay, otherLanguage
      translationPieces.ts   # the Pieces: one table by kind (units, Modes, record, name), order, missing, estimate
      translationAdditions.ts # where text Claude adds later is kept: withAdditionIn, grillWithAdditionsIn,
                             # withExplanationAsFeedback (a closed choice Question's feedback in every version)
      jsonWalk.ts            # records walked as JSON (identityKeys, overlaid, covers, stillTranslates…)
      strings/               # the app's own text, an English and a Chinese dictionary per area:
                             # labels, shell, home, briefing, grill, learn, server; index.ts has
                             # stringsFor(language), and languageNames, languageTags (languages.ts)
    server/
      main.ts                # wires real adapters, starts server, opens browser
      composeGrillTutor.ts   # builds everything for one Sessions folder; switching rebuilds
      claude/                # runner.ts (seam), sdkRunner.ts, scriptedRunner.ts, fakeClaudeScript.ts,
                             # tutor.ts, learnTutor.ts, replySchemas.ts, instructions.ts,
                             # roundChecks.ts (the build-Round checks, pure),
                             # grillInstructions.md, learnInstructions.md,
                             # translator.ts (the translate step), translationChecks.ts (pure),
                             # translationInstructions.md
      grill/                 # rules.ts (pure: also choiceVerdict, withChoicesShuffled), grillCommands.ts
      shuffle.ts             # seeded option shuffles (shuffleChoices, seedOf), for Learn's Quiz and Grill
      learn/                 # rules.ts (pure), learnCommands.ts, lessonDocuments.ts (HTML files)
      sessions/              # store.ts, service.ts (queue), sharedCommands.ts, briefing.ts, markdown.ts,
                             # translateSession.ts (the translateSession command)
      ingest/                # ingest.ts, converters.ts, officePdfExporter.ts,
                             # pdfText.ts (a PDF's text layer, cached by content), fixtures/ (test files),
                             # html.ts (decoding HTML in its declared charset, and the parse5 tree helpers
                             # elementsWhere / elementsIn / attributeOf; the converter and links.ts share it)
      web/                   # webFetcher.ts (seam), fakeSiteFetcher.ts (the fake site, for tests),
                             # addressRules.ts (the address rules both seams go by: checkedAddresses, checkRequest,
                             # pinnedLookup, nodeNames, userAgent), pageRenderer.ts (seam),
                             # browserProxy.ts (its browser's checking proxy), fakePageRenderer.ts (the fake
                             # browser, for tests), notionPages.ts (seam: a Notion site's page from Notion's page
                             # data), notionBlocks.ts (Notion blocks → HTML and links), fakeNotionPages.ts (the fake
                             # Notion page data, for tests), fixtures/ (saved Notion page data), crawler.ts,
                             # robots.ts, scope.ts (scopeOf), reach.ts (reachOf: a Reach's fetches/follows by clicks),
                             # links.ts, contentType.ts (charsetOfContentType, mimeTypeOf), reading.ts (what an
                             # original holds and whether it is readable: contentOf, readingOf; renderedPageId),
                             # crawls.ts (the crawl jobs), fetchedPages.ts (the fetched-pages store),
                             # pageSetStore.ts (Page sets saved to a folder the learner picks, and opened again)
      settings/              # settingsStore.ts (the only settings.json reader/writer),
                             # sessionsFolders.ts (+ Windows folder picker)
      folderOpener.ts        # opening a folder in Explorer (seam; a fake records it)
      api/                   # routes.ts, settingsRoutes.ts, sessionsFolderRoutes.ts, crawlRoutes.ts, pageSetRoutes.ts,
                             # testApp.ts (test harness), translationTestSupport.ts (the Translation tests'
                             # helpers), *.test.ts
    web/                     # Vite root
      index.html  src/{main.tsx, App.tsx, router.ts, api.ts, language.tsx, useSession.ts, useDarkMode.ts, textSize.ts, sessionProgress.ts, styles.css}
      src/screens/  src/components/
```

## 2.3 Modules and seams

```
web ──HTTP + SSE──▶ api (routes) ──▶ SessionService (queue per Session)
                                       ├─ sharedCommands ─┐
                                       ├─ grillCommands ──┼─▶ grill/rules (pure)   ─┐
                                       ├─ learnCommands ──┘   learn/rules (pure)    ├─▶ SessionStore (disk)
                                       ├─ translateSession ─▶ Translations (pure) ──┘
                                              │                                      │
                                              └─▶ Tutor / LearnTutor / Translator ─▶ ClaudeRunner [seam: sdk | scripted]
                                   Ingest ─▶ converters + OfficePdfExporter [seam: powershell | fake]
web ──HTTP + SSE──▶ crawlRoutes ──▶ Crawls ─▶ Crawler ─▶ WebFetcher [seam: node http/https | fake site]
                                                         ├▶ NotionPages [seam: Notion's page data, through the WebFetcher | fake]
                                                         └▶ PageRenderer [seam: Edge/Chrome | fake browser]
                                      └─▶ FetchedPagesStore (cache folder) ◀── SessionStore.create (Start)
web ──HTTP──▶ pageSetRoutes ──▶ PageSetStore ─▶ FetchedPagesStore (save reads originals, open stores them; never fetches)
                     └─▶ FolderPicker [seam: Windows dialog | fake], FolderOpener [seam: Explorer | fake]
```

| Module | Interface | Hides |
|---|---|---|
| **grill/rules** | `applyGrillEvent(progress, ideas, event)`, `planNextRound(progress, ideas)` | Levels, statuses, understood-at-Apply, hint cap, pick order, final-round grouping and pass/fail, start over. Throws `GrillRuleError` on illegal events. |
| **learn/rules** | `applyLearnEvent`, `shuffleQuiz`, `planReviewLessons`, `nextReviewGroup`, `isReviewUnlocked`, `lessonFileName`, `nextLessonNumber` | Learn's state machine; seeded shuffle (mulberry32); review grouping (≤6 per group). |
| **SessionStore** | `list, listRemoved, existingFolderNames, create, copyPrefill, read, readLive, write, readGrill, writeGrill, readLearn, writeLearn, readRecords, writeRecords, writeFiles, renderFilesInLanguage, remove, restore, deleteLearnFolder, readLearnFile, readDocsFile, readDocument, readDocumentTexts, deleteTranscript, sessionFolder` | Folder layout, zod on every read/write, atomic writes (temp file + rename), path safety, GLOSSARY.md + summary.md + Learn's pages rendering (each piece's version in the current Language, else its original; `rendered.json` says which Language they were rendered in), transcript deletion. `list` / `listRemoved` go through every folder in the Sessions folder: a Session, else a damaged folder with its problem, except a Page set's folder (one holding a `page-set.json` and no `session.json`), which is neither; `existingFolderNames` (the home's `takenNames`) counts every folder, Page sets included, so a new Session can't take a Page set's name. `readRecords` / `writeRecords` read and save the Session and both Modes' progress together (`SessionRecords`): every record is written before any file is rendered, and the files once; a file that can't be written then fails as `FilesNotWrittenError`, the records kept. `writeFiles` renders every file again from the saved records. `readDocumentTexts` gives every Document's text for the Visual checks (`DocumentTexts`: extracted text, the TXT/MD copy, or a PDF's text layer through `PdfTexts`; `""` for none). `create` takes dropped files, a Copy's kept Documents (each with its `address`, if any, and a web Document with the charset its server declared, from the FetchedPagesStore by its hash) and fetched items (`{ id, name, address? }`, read from the FetchedPagesStore, never fetched again, each Document's `address` the item's `address` when the store found that content there, else the store's first final address, so never an address the request made up; an id it doesn't hold is refused) and hands them all to Ingest as one batch, in that order; it records the Web links given. |
| **Ingest** | `check({files:[{name,sha256}]})`, `prepare(dropped: {fileName, bytes, charset?, address?}[]) → {documents, writeInto(sessionFolder)}` | Hashing, cache, converters, Office export, duplicate/empty/unsupported rejection (whole batch rejected before writing). A fetched page is converted in its server's declared `charset`; `address` goes onto the Document. |
| **WebFetcher** (seam) | `get(url, {signal?, checkRedirect?}) → {finalUrl, status, contentType, bytes} \| {problem}`; `post(url, {contentType, text}, {signal?})`, the same answer, following no redirect (for NotionPages) | http/https only, this computer's and link-local addresses (169.254.0.0/16, fe80::/10) refused after name resolution (private network allowed), each hop connecting only to the addresses it checked (`pinnedLookup`, so a DNS answer that changes after the check is never used), 20 s timeout, 10 MB cap, ≤5 redirects, the User-Agent "Learn & Grill (personal study tool)". `createNodeWebFetcher` (real) or `createFakeSiteFetcher` (tests: a table of addresses → responses). |
| **PageRenderer** (seam) | `session() → { render(url, {signal?}) → {finalUrl, html, title} \| {problem, retryAfter?} \| {unavailable: true}, close() }` | One browser per session (the Crawler holds one per crawl, closed when it ends or is cancelled), launched on the first render (Edge, else Chrome; neither → `unavailable`) and closed by `close`; one browser context per session, so a crawl's pages share its cookies and HTTP cache (a site's scripts load once) and nothing outlives the crawl. Lock-down: the start address checked with the address rules (`checkRequest`), then every request the browser makes (each redirect hop, https and web-socket tunnels, loopback too) goes through a checking proxy on 127.0.0.1 that applies the same rules and connects only to the addresses it checked (`browserProxy.ts`); a fresh temporary profile per launch; service workers blocked; images, media and fonts refused, and navigations away aborted, over the browser's own protocol (a browser-level CDP `Fetch` session; Playwright's routes would turn the HTTP cache off); WebRTC kept to the proxy; User-Agent = the browser's own + "Learn & Grill (personal study tool)". Waiting: no request under way for 500 ms, or the body's text unchanged for 1.5 s after the load event, whichever comes first (also after each round of toggles); grow the window (width unchanged) to the page's height, the most the page or a scrolling box at least half the window tall holds below its bottom, until nothing has grown for 1 s, at most 30,000 px, never scrolling (a virtualized page such as Notion's keeps only the blocks in view; a page that grows with the window stops it); open every `<details>`; click each closed toggle (`aria-expanded="false"`, shown, not a link nor in one, not `input/select/textarea/option` nor a button in a form) once, round after round, at most 200, growing the window again after each round; after the load the main frame is never navigated away and new windows are closed; all within 30 s, keeping what loaded. Problems: `timeout` (no answer in 30 s), `status` (the page's last navigation answered ≥400; with its `retryAfter` header), the refusal (`notHttp`, `thisComputer`, `linkLocal`, `unreachable` for a name that doesn't resolve) for the page or a redirect, else `unreachable`. `createBrowserPageRenderer` (real) or `createFakePageRenderer` (tests: a table of addresses → rendered HTML or a problem, `hang`, an `unavailable` switch; `renders`, `launches`, `browsersOpen`). |
| **NotionPages** (seam) | `read(url, {signal?}) → {finalUrl, html, title, links} \| {problem, retryAfter?} \| {unsupported: true}` | A public Notion site's page (`https://*.notion.site/…<32 hex id>`) read from the page data Notion's public pages load (ADR 0009), with no browser: `POST https://app.notion.com/api/v3/loadPageChunk` `{pageId, limit: 100, chunkNumber: 0, cursor: {stack: []}, verticalColumns: false}`, then `POST …/syncRecordValuesMain` `{requests: [{table: "block", id, version: -1}]}` for the blocks the page holds that are still missing (toggles' and callouts' contents, tables' rows, synced blocks, mentioned pages' titles; never what a sub-page holds), at most 100 ids a request, round after round, never an id twice, at most 2000 blocks a page; the request shapes and host are `notion-client` 8.0.8's, written here (no dependency) so every request goes through the WebFetcher (address rules, User-Agent, timeout, size cap). Records are read wrapped once or twice (`{value: {value: block}}`, February 2026). `notionBlocks.ts` makes the HTML: the title as `<title>` and `<h1>`; text, headings (h2–h4; a folded heading's contents after it), bulleted/numbered lists (nested), to-dos (☑/☐), quotes and callouts (`<blockquote>`), code, tables (column order, header row), dividers, equations (`$$…$$`), bookmarks, toggles (`<details open>` with their contents), column layouts, links to a page, synced blocks; any other type keeps its plain text; marks bold, italic, strikethrough, code, links, inline equations, dates; sub-pages, links to a page, page mentions and links to Notion pages (relative, `notion.so`, `app.notion.com` or the same site) become `https://<site>/<id>` links, which are its `links`. Problems: the WebFetcher's, or `status` for a non-200 answer (with its Retry-After); `unsupported`: an address that isn't a Notion site's page, an answer that isn't JSON or has no `recordMap.block`, or no page record (Notion's format changed). `createNotionPages(fetcher)` (real) or `createFakeNotionPages` (tests: a table of addresses → pages read, a problem or `unsupported`, an address not listed unsupported; `reads`). |
| **Crawler** | `createCrawler({fetcher, renderer, notion?, pages, pauseMs, sleep?, now?}) → { crawl(link, {maxPages, reach?, clicks?, signal, onProgress, keep}) → CrawlResult }` (`{end, items, noBrowser}` \| refused; progress `{found, fetching, rendering}`) | robots.txt (RFC 9309), the Reach (`reachOf` in reach.ts: Under this address, the default = same origin under the link's folder; Linked from this page = same scheme, host and port at any path, within `clicks` 1–3, default 2, a page at that many clicks fetched but not followed; other sites never), breadth-first walk of HTML links and supported linked files counting each address's clicks (a file is one click further than its page), a redirect out of the Reach failing that page (`movedOutsideReach`, "moved outside the link's reach"), the limit, the 1 s pause (none after a 304), dedupe by SHA-256, failures with their `WebProblem`, cancellation. Each fetched original goes to `keep(original, bytes)` as it arrives; a page `pages` (the FetchedPagesStore) held is asked for only if it changed and reused on 304. Pages built by JavaScript: an HTML page (fetched, or reused on 304) with fewer than 30 words of main text (`readHtmlPage`) is rendered with the PageRenderer after the pause, and the finished page kept instead: its original is the rendered HTML as `text/html; charset=utf-8`, its id the SHA-256 of its main text (`renderedPageId` in reading.ts; so dedupe and "already fetched" go by text), no validators (rendered fresh every crawl), links taken from it, its final URL checked against the Reach like a redirect; a render's problem fails the page; still under 30 words, it stays nothing readable. Once a render on a site (origin) was readable, the rest of the crawl's page addresses there (those an HTML type is suggested for) are rendered without a plain fetch; files are always fetched. No browser: the page is kept as fetched, `noBrowser`, nothing more is rendered. Notion sites: a page address on `*.notion.site` naming a page id is read first with NotionPages after the pause (neither fetched nor rendered; progress `rendering` unchanged), kept as a rendered page is (the HTML read, its id the hash of its main text, no validators), however short, its links the sub-pages and same-site Notion pages it gives, then filtered by the Reach and robots.txt as any links, a page queued once by its site and id whatever address names it; on `unsupported`, or a problem other than 429, the page is rendered with the PageRenderer instead (then fetched if no browser is found), and, unless that problem was a 4xx status (that page's, as a page that isn't public), the rest of the crawl's pages on that site are read as any site's. The site's own robots.txt is read as for any site; an address there naming no page (the site's root) is fetched as any page. A 429 (fetch, render or Notion read) waits its Retry-After (seconds or a date; 10 s if none; at most 60 s; cancellable) and is asked once more; a second 429 fails the page with its status. A rendered page is one item toward the limit. |
| **Crawls** | `createCrawls({crawler, fetchedPages, language, now?}) → {start, has, view, subscribe, cancel}` | The crawl jobs the form follows (in memory, belonging to no Session; an ended one is forgotten after 30 minutes, and only the 20 that ended last are kept); stores every fetched original as it arrives (recording its final address with the store even when the content was held already), the job keeping only its reading (`readingOf`); names each item as its Document would be named, with its words and readability; problems worded in the Language when read. |
| **FetchedPagesStore** | `createFetchedPagesStore(cacheDir) → {has, read, store, latest, remember}` | `<cacheDir>/fetched/<sha256>/`: the original and its meta (address, final address, title, type, Content-Type), atomic, first entry kept; `read(sha256, foundAt?)` is null for anything that isn't a content hash. `<cacheDir>/fetched-found-at/<sha256>/<sha256 of the address>.json`: every final address the content was stored with (`store` records it even when the entry was there), so `read` gives the entry with `finalAddress` = `foundAt` when the content was found there, else its first final address. `<cacheDir>/fetched-addresses/`: what each address held last, with its ETag / Last-Modified. |
| **Tutor** (per Mode) | `brief, findSources, buildRound, grade, hint, explain, answerSideQuestion, simplify, summarize, compact` | Prompts, JSON schema, zod validation + step checks, one retry, location normalisation, fresh-conversation context. Each step that writes text returns `writtenIn`, the Language its call was made in. |
| **LearnTutor** | `writeLesson, writeReviewLesson, rewriteLesson` (each given the `documentTexts`), `answerSideQuestion` | Lesson prompts, quiz checks, the Visual checks as a soft check and the drop after the one retry (`visualsDropped`); Ask Claude told which Visuals the open Lesson shows when some were dropped. Reads no files. |
| **Translator** | `createTranslator(runner, settings) → { translatePiece({records, piece, target, sessionFolder, signal}) → records }` | The translate step: a one-off call (`mode: null`: no conversation resumed or kept) on the Model and Effort Settings (`settings.model()`, `settings.effort()`, read as each call is made) with the translation instructions and the target's Language instruction; per piece kind, the JSON sent, the reply schema and how the reply goes back to the units; the checks (`translationChecks.ts`: structure, quotes, maths) with one retry; `ClaudeReplyError` after two failures. Saves nothing. |
| **ClaudeRunner** (seam) | `run(request) → {output, sdkSessionId}`, `compact(request)`, `listModels() → ModelInfo[]` (the Model list the Claude login offers; no message sent) | `sdkRunner` (real) or `scriptedRunner` (tests, `dev:fake`). |
| **OfficePdfExporter** (seam) | `missingApplication(type)`, `exportPdf(in, out, type)` | PowerShell COM (real) or fake writing a stub PDF and counting calls. |
| **SessionService** | `createSessionService(store, handle, language)`: `createSession, view, run(sessionId, command), remove, subscribe, whenIdle, hasQueuedCommands`; handlers get `context = {setBusy, signal, workingFor(modes)}` | One promise-chain queue per Session (case-insensitive id), busy state, last error + Retry, cancellation, listeners. Each view is the records overlaid in `language()` with the offer to translate; `subscribe` brings the Session's saved files into the current Language (`renderFilesInLanguage`). `workingFor` says which Modes' Start over cancels a running command (translateSession, piece by piece). |
| **SettingsStore** | `createSettingsStore(settingsFile) → {read, language, setLanguage, quizLength, grillFormats, textSize, model, effort, modelList, save, saveChange, saveModelList}` | settings.json: read once at startup, held in memory, each `save(change)` merged into the copy and written atomically, one at a time (so two folder saves never overwrite each other); a known key that doesn't fit is dropped alone, unknown keys kept. The Language is held in memory only: `"en"` at each launch, `setLanguage` changing it until the app is closed. `quizLength()` is the saved `quizLength`, else 4; it is saved with `save({quizLength})`. `grillFormats()` is the saved `grillFormats`, else `["open"]`; it is saved with `save({grillFormats})`. `modelList()` is the saved `modelList`, else the built-in list (`builtInModelList`, `shared/modelChoice.ts`: Opus 5.5, Effort `high` only, `updatedAt` null). `model()` and `effort()` are the saved `model` and `effort` resolved against `modelList()` by `resolveModelChoice` (`shared/modelChoice.ts`): the saved Model if listed, else the row whose value is `default`, else the first row; the saved Effort if that Model supports it, else `high` if offered, else none (`undefined`), always none for `supportsEffort: false`. `saveChange(change)` saves a PUT's change in one save, refusing a Model or Effort the list doesn't offer (`modelChangeOf`) with `SettingsChangeError`; `saveModelList(models)` saves an update's list with the Model and Effort resolved against it (`modelListChange`) and answers the notice. |
| **PageSetStore** | `createPageSetStore({fetchedPages, language, sessionsFolders}) → {save(folder, {webLinks, pages: FetchedItem[]}) → {folder, added, replaced, kept}, locate(folder)}` | A Page set's folder (see Page set below): a full path, created if missing; refused (`PageSetError`, worded in the Language) when it is a file, a listed Sessions folder itself ("<folder> is a Sessions folder, which holds only Sessions. Choose a folder inside it, or another folder."), at or below a Session's folder in a listed Sessions folder (it, or a folder between the Sessions folder and it, holds a `session.json`: "<folder> is inside the Session folder <that folder>. Choose a folder outside it."), holds other files without a `page-set.json`, or its `page-set.json` doesn't parse. Reads every original from the FetchedPagesStore by id (under the item's `address` when the store found its content there) before writing (an id it doesn't hold is refused); a page whose address is in the Page set with the same id is kept, with another id replaced keeping its file names; new pages named from the item's name (the Document name rule, its type's extension; " (2)" for a stem in use, case-insensitively, in the index or on disk); Web links merged by address (the newest Reach wins). Files written atomically, `page-set.json` last; saves run one at a time. `locate` gives a folder holding a `page-set.json` as a full path, else "This folder isn't a Page set." `open(folder) → {folder, webLinks, items: FoundItem[]}` reads `page-set.json` (missing or unparsable: "This folder isn't a Page set.") and each page's file as it is now: stored into the FetchedPagesStore with the index's address and title (the HTML's own title when it has one), its item named after its file (unique, the Document name rule), words and readability as a crawl reads them (`readingOf` in `reading.ts`), `alreadyFetched` false. Its id is the index's while the file is unchanged (its bytes' hash, or for a page rendered in the browser its main text's hash, as the crawl gave it), else its bytes' hash (edited by hand). A page whose file is gone is an item with id null and "Missing from the Page set." |
| **sessionsFolders** | `createSessionsFolderControl({settings, defaultFolder, lock, isBusy, open}) → {list, change, refuseIfLocked}`, `createWindowsFolderPicker` (`pickFolder(description)`) | The saved list (through the SettingsStore), folder checks, switching. The picker's description is worded in the Language (`server.folderPicker`). |
| **strings** | `stringsFor(language) → {labels, shell, home, briefing, grill, learn, server}`; web: `useStrings()`, `useLanguage()`, `<LanguageProvider>` | Every user-facing string in English and Chinese; the Chinese dictionaries are typed against the English, so a missing one fails the typecheck. Strings with values are functions. |
| **Translations** (pure; `shared/translations.ts`, `translationPieces.ts`, `translationAdditions.ts`) | translations: `overlayRecords / overlaySession / overlayGrill / overlayLearn(…, language)`, `languageOf`, `hasVersionIn`, `shownIn`, `shownTexts`, `textOf`, `withTranslation`, `isLearnersOwn`, `otherLanguage`; translationPieces: `allPieces`, `missingPieces`, `unitsOf`, `modesOf`, `savedIn`, `pieceName`, `translationOffer`, `translationMinutes`; translationAdditions: `withAdditionIn`, `grillWithAdditionsIn`, `withExplanationAsFeedback` | Each record's `writtenIn` (else Han detection) and `translations`; the overlay (text from the current Language's version, everything else from the original; no bookkeeping fields); one table of what each kind of Piece is made of, which Modes it belongs to, which record keeps it and its name; the pieces in translation order (Briefing first); the learner's own words never counted; the additions rule (text Claude adds goes on the version in the Language of its call, which becomes the original when it was a Translation; the other version counts as missing). The view, prompts, saved pages and the Summary file are built from the overlay; commands save to the originals. |
| **api** | Hono app | Thin: parse with zod, call module, map errors. |

### Command flow (every Claude-backed action)
1. `POST /api/sessions/:id/commands` with a `SessionCommand` (discriminated union on `type`).
2. `SessionService.run` enqueues it behind the Session's earlier commands (two clicks never race; shared glossary never overwritten). Start over first cancels its own Mode's queued/running commands (AbortSignal); Delete cancels all. `translateSession` works for the Mode of the piece it is translating (both Modes for the Briefing; `context.workingFor`), so a Start over cancels it while it is on that Mode's piece, or as it reaches one.
3. The command is routed by schema: shared → `sharedCommands` (`translateSession` → `translateSession.ts`, one translate call per missing piece, each saved as it passes; it ends with an error naming the pieces that failed their checks twice, with the ending error's message when another error stopped it), Grill → `grillCommands`, Learn → `learnCommands`.
4. The handler: read record → check with the pure rules (a "dry run" event before spending a Claude call) → `context.setBusy("Grading…", questionId?)` (published to SSE) → call Tutor → apply event → one `store.writeRecords` with every record the call changed (the glossary or Briefing with the Mode's progress). The Briefing helpers (`writeBriefing`, `lookUpAddedIdeas`) return the Session and conversation id for the caller to save that way, before any further Claude call. A command with two Claude calls saves after the first (a checkpoint), so Retry repeats only the second: the grade before the Summary; Learn's accepted Briefing before its first Lesson; a lookup before Round 1.
5. Errors are **never thrown to the client**: they are stored as `view.error = {command, message}` and the page shows Retry. A handler can throw `RetryWithCommandError` to make Retry send a different command (e.g. the grade was saved but the Summary failed → Retry = `writeSummary`; first Lesson failed after accepting → Retry = `openLesson`). A save that kept its records but couldn't write the files (`FilesNotWrittenError`) shows "Your work is saved, but the Session's files couldn't be updated: …" with Retry = `writeFiles` (a shared command, no Claude call, which clears the error); a two-step command's first save goes on to its second step instead (Retry = `writeSummary`, `openLesson`, `acceptBriefing`). A cancelled call isn't an error.
6. After every command, the new view is published to subscribers and returned.

### Sessions folder switching
`composeGrillTutor` builds store + service + routes for one Sessions folder (`openSessionsFolder`). An outer Hono app forwards every request to the open one (`open.app.fetch(req.raw, env)`). `change()` refuses while `service.hasQueuedCommands()`. The returned `service` and `store` are getters (tests use them).

### The Language getter
`createApp` builds one SettingsStore and passes `settings.language` (a getter, `() => Language`, never a value) to everything that writes for the learner: the SessionStore (Summary file, Learn's saved pages, Session name rules' messages), the shared, Grill and Learn command handlers (busy messages, rename's name messages), the translateSession command (the Language translated into, read again before each piece), both Tutors (the Language instruction appended to each step's instructions) and the SessionService (each view is the records overlaid in the Language, with the offer to translate; opening a Session re-renders its files if they were rendered in the other one). Each reads it at the moment it is used, so a switch takes effect from the next call or write with no restart; a running call finishes in the Language it started with. `settings.quizLength` goes to the LearnTutor the same way, read as each lesson, review lesson or rewrite call is made. Both Tutors and the Translator get `{ language, model, effort }` (`CallSettings`, `runner.ts`), read once as each Claude call starts (`conversationRequest`, `modeSteps.ts`), so a Model or Effort change applies to every Session from its next call, and a step's retry keeps what the call started with.

## 2.4 On disk

### Session folder `<SessionsFolder>/<session name>/`
```
session.json          shared setup (below)
GLOSSARY.md           rendered from the glossary on every write (read by /wait-what)
docs/<original files> copies of what you dropped or a crawl fetched (never modified)
docs/extracted/<name>.md   converted text (DOCX, PPTX, XLSX, CSV, HTML)
docs/extracted/<name>.pdf  Office PDF export (DOCX, PPTX only)
grill/grill.json      Grill progress
grill/summary.md      rendered when grill.summary exists, removed otherwise
rendered.json         { language }: what summary.md and learn/'s pages were last rendered in; opening the
                      Session in the other Language renders them again
learn/learn.json      Learn progress
learn/lessons/0001-<slug>.html   learn/reference/key-ideas.html, how-it-all-fits.html
learn/assets/lesson.css          saved as written; served by the app with the Text size's screen rules added
```
Session id = folder name = name typed on the form. Never moved or renamed (the SDK keys transcripts by working directory).

### Shapes (zod in `shared/schemas.ts`)
```ts
SourceLocation { file, page?, slide?, sheet?, heading? }          // file = the Document's bare name
Session {
  id, title, createdAt, updatedAt,              // no model: a `model` an older session.json kept is stripped on read
  directions, directionsChangedAt?,                                // stamped by setDirections
  copiedFrom?, startedWith?: Mode, removedAt?,
  files: { name, type, path, sha256, extractedPath?, pdfExportPath?, address? }[]   // ≥1; address: a web Document's
  webLinks?: { address, reach: "under"|"linked", clicks? }[]            // the Web links given (http/https), each with its
                                                                        // Reach (clicks 1–3 for "linked"); a plain string
                                                                        // (before Reach) reads as { address, reach: "under" }
  briefing?: { summary, simplerSummary?, ⟨T⟩ }
  ideas: { id, title, description, sources: SourceLocation[], addedByYou?, notInDocuments?, rewordedByYou?, ⟨T⟩ }[]
  glossary: { term, definition, source?, editedByYou?, ⟨T⟩ }[]
  notes: { id: "n1".., text (≤2000), ideaId?, createdAt }[]   // default []
}
// ⟨T⟩ = writtenIn?: Language, translations?: { [other Language]?: <the record's text> } (ADR 0005). The text
// shapes are the `…TextSchema`s: BriefingText { summary, simplerSummary? }, KeyIdeaText { title, description },
// GlossaryTermText { term, definition }, RoundText { questions: { id, text, hints, choices?, explanation?, feedback?,
// simplerFeedback? }[] }, SideQuestionText { answer, simpler? }, GrillSummaryText { overview, takeaways }, LessonText
// { content's texts, quiz: { question, choices, explanation }[] }. rewordedByYou / editedByYou: the learner's words,
// never translated. A Lesson's Quiz question and a Round's choice Question are sent to the translator with their
// correctIndexes beside the choices, which must come back unchanged, so every choice keeps its place; correctIndexes,
// picked / chosenIndexes and the quote stay on the original. A choice Question closing takes each Translation's own
// explanation as that Translation's feedback, so the Round stays translated.
GrillProgress {
  status: "briefing"|"active"|"final"|"finished", sdkSessionId?, directionsToldAt?,   // the Directions edit its
                                                                                       // conversation knows of
  ideaProgress: { ideaId, status: "unseen"|"missed"|"partial"|"understood", level: 1|2|3|4 }[]
  rounds: { number, kind: "normal"|"final", questions: Question[1..5], ⟨T⟩ }[]
  sideQuestions: { question, answer, location?, isHint?, simpler?, ⟨T⟩ }[]
  summary?: { overview, takeaways: { ideaId, takeaway }[], ⟨T⟩ }
}
Question { id: "r2q3", text, ideaIds[≥1], level, format?: "open"|"single"|"multiple",
           choices?: string[3..5], correctIndexes?: number[≥1], explanation?,
           answer?, picked?: number[≥1], hints: string[], gaveUp,
           verdicts?: { ideaId, verdict: "correct"|"partial"|"wrong"|"gave-up" }[],
           feedback?, simplerFeedback?, quote?: { text, location } }
           // closed = verdicts present or gaveUp
           // format absent = Open answer (every Question saved before choice Questions): `answer` is the learner's text,
           //   and it has no choices, correctIndexes, explanation or picked
           // single / multiple = a choice Question: choices (in the app's shuffled order), correctIndexes, explanation
           //   and quote are written with it; its Answer is `picked` (sorted indexes into choices); once closed,
           //   feedback = explanation
LearnProgress { status: "briefing"|"active"|"finished", sdkSessionId?, directionsToldAt?, lessons: Lesson[], sideQuestions: SideQuestion[] }
Lesson { number, kind: "idea"|"review", ideaIds, createdAt, fileName,
         content: { title, whyItMatters,
                    sections: { heading, text, sources[≥1], ideaIds?, addedFromQuestion?, visual?: Visual }[],
                    example: { text, source?, visual?: Visual }, recap: string[], buildsOnIdeaIds,
                    referenceEntries: { label, text }[] },
         quiz: { question, kind: "single"|"multiple", choices, correctIndexes, explanation, ideaIds?, chosenIndexes? }[],
         visualsDropped?: true,   // the Visual checks dropped Visuals Claude wrote for this version
         ⟨T⟩ }
Visual (ADR 0007) = { summary, sources[≥1], workedOutFrom? } and, by kind:
         | { kind: "table", columns: string[2..8], rows: string[][1..20] }
         | { kind: "chart", chartKind: "line"|"bar", xLabel, yLabel, xValues: (string|number)[1..40],
             series: { name, values: number[1..40] }[1..4] }
         | { kind: "diagram", steps: { label, note? }[2..8], loops: boolean }
// A Lesson reply takes any value as a Visual (visualReplySchema); the Visual checks hold it to this shape.
// VisualText (in LessonText): summary, workedOutFrom, columns, rows, xLabel, yLabel, xValues, series names, steps.
TranslationPiece = {kind:"briefing"} | {kind:"lesson", lessonNumber} | {kind:"round", roundNumber}
                 | {kind:"sideQuestions", mode} | {kind:"summary"}
```
Ids: ideas `i1..`, questions `r<round>q<n>`, notes `n1..`.

**Legacy data:** old files may carry status `"ended"` (End session was removed). Parse it with a zod transform: an ended Grill becomes `final` if its last round is final, `active` if it has rounds, else `briefing`; an ended Learn becomes `active` if it has lessons, else `briefing`. Old Questions with `unanswered: true` are just stripped (they reopen). You only need this if you import old data.

### Session view (what the page renders)
`SessionView = { session, grill | null, learn | null, translation: { missingPieces, minutes } | null, busy: {command, message, questionId?} | null, error: {command, message} | null }`. `session`, `grill` and `learn` are the records overlaid in the current Language (each piece's version in it, else its original; no `writtenIn` or `translations`). An open choice Question comes without `correctIndexes`, `explanation` and `quote`, so its answer can't be read in the browser; they come once it is closed (`grillAsShown` in `shared/grillLimits.ts`; the view's schema takes them as missing only then). `translation` is the offer to translate the pieces with no version in it (null when none).

### Home list item
`{ id, title, createdAt, updatedAt, stage: "reading"|GrillStatus, roundCount, understoodCount, ideaCount, learnStatus?, lessonsDoneCount, modes: Mode[], removedAt? }`. `stage` = Grill status, else `briefing` if a Briefing exists, else `reading`. `modes` = Modes started; before any, `[startedWith]` (both if unknown).

### Conversion cache `codes/cache/<sha256>-v<converterVersion>/`
`text.md`, `export.pdf` (DOCX/PPTX), `meta.json` (written **last**: its presence = complete entry). Built in a temp folder then renamed (another Session winning the race is fine). The version is the type's converter's (`converterVersions` in `server/ingest/ingest.ts`: HTML 3, the others 2); bump a type's when its converter's output changes, so only that type is converted again. `CACHE_DIR` env moves it.

### Fetched pages `codes/cache/fetched/<sha256>/`
`original` (the bytes as fetched) and `meta.json` (`FetchedPage { sha256, address, finalAddress, title, type, contentType, fetchedAt }`, written **last**), built in a temp folder then renamed. Kept by content: the first entry for a content stays. A crawl stores each original as it arrives; Start reads them back by id (the content hash), so it uses exactly what was found, even after a restart. Never cleaned.

`codes/cache/fetched-found-at/<sha256>/<sha256 of the address>.json`: `{ address }`, one per final address a content was found at besides its entry's own (a crawl, or opening a Page set). The same content found at two addresses has one entry; Start, saving a Page set and opening one take the address the form showed only when it is the entry's or one recorded here, so a page keeps the address it was found or saved at, and a request can't give it any other.

`codes/cache/fetched-addresses/<sha256 of the address>.json`: `FetchedAddress { address, sha256, etag?, lastModified? }`, what an address (as linked) held when last fetched and its server's validators. A later crawl sends them (`If-None-Match` / `If-Modified-Since`); on 304 it reuses the original held, downloading nothing and not pausing after. A server that sent no validators is fetched in full again.

### Page set (a folder the learner picks: anywhere, or in a Sessions folder beside the Sessions, never inside a Session's folder)
```
page-set.json      PageSetIndex { version: 1, webLinks: WebLink[], pages: PageSetPage[] }, written last
pages/<name>.<ext> each page's original as fetched (from the fetched-pages store), named after its title
text/<name>.md     its main text: an HTML page's main text, a text file's text, a converted file's text
```
`PageSetPage { file: "pages/…", text: "text/…" | null (a PDF, or a file that can't be converted), address (final, http/https), title | null, words | null, type, contentType (as served, for the charset), id (content hash when saved), savedOn }`. Paths are checked on every read: `pages/` or `text/` then one file name with nothing Windows forbids, so an edited index can't reach outside the folder. Saving again never deletes: pages not saved this time, and their files, stay.

Beside it, `codes/cache/<sha256>-pdf-text-v<pdfTextVersion>.txt`: a PDF Document's text layer (`""` for a scan or a locked PDF), read lazily the first time a Lesson's Visual checks need it and written atomically, so Sessions made before it need no re-ingest.

### Converters (each labels locations so Claude can cite)
| Type | How |
|---|---|
| PDF, TXT, MD | none; Claude reads the copy directly (PDF page numbers come for free) |
| DOCX | mammoth → HTML → turndown (atx headings, `-` bullets, **turndown escaping disabled**: `escape = t => t`), plus Office PDF |
| HTML | `readHtmlPage(bytes, charset?)`: decoded by BOM, else the caller's (HTTP) charset, else `<meta charset>`/`http-equiv`, else UTF-8 (the platform's `TextDecoder`: GBK, Big5, Shift_JIS…); parsed with parse5; main text = `<main>`/role main, else the `<article>`s, else `<body>`; drops `nav aside form script style noscript iframe svg template` and form controls, roles navigation/banner/contentinfo, and `header`/`footer` not inside a sectioning element (a form holding most of the text, as ASP.NET pages wrap everything, keeps its content); images → alt text; the `<title>` (else first heading) as a `#` heading unless the text opens with it; then turndown as above. Also gives the title and the main text's `countWords` |
| PPTX | jszip; read `ppt/presentation.xml` slide order via rels; `## Slide N` per slide; all `a:t` runs per `a:p` paragraph (**`trimValues: false`**, or words glue together); speaker notes as `**Notes:**` (drop the lone slide-number paragraph); plus Office PDF |
| XLSX | exceljs; `## Sheet: <name>` Markdown table per non-empty sheet; dates ISO, formulas → result, rich text joined |
| CSV | RFC 4180 parser (quotes, doubled quotes, newlines in quotes, BOM) → `## Sheet: <file stem>` table |

### Office export (`scripts/export-pdf.ps1`)
- `-CheckKind docx|pptx` prints `available`/`missing` (via `[type]::GetTypeFromProgID`). Cached per type.
- Word: own `Word.Application` instance, invisible, `Documents.Open(path, $false, $true /*ReadOnly*/, $false)`, `ExportAsFixedFormat(out, 17)`, `Close(0)`, `Quit()`.
- PowerPoint: `Presentations.Open(path, -1 /*ReadOnly*/, 0, 0 /*no window*/)`, **unhide hidden slides in memory** so PDF page N = slide N, `SaveAs(out, 32)`, close; quit only if no presentations were open before.
- Run with `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File …`, 180 s timeout, `windowsHide`.
- Ingest works on a copy of the bytes inside the cache temp folder, so the original is never opened.

### settings.json (repo root)
```json
{ "sessionsFolders": ["C:\\…\\sessions", "D:\\Study\\Sessions"], "currentSessionsFolder": "D:\\Study\\Sessions", "quizLength": 4, "grillFormats": ["open"], "textSize": "normal",
  "model": "claude-sonnet-5-5", "effort": "medium",
  "modelList": { "updatedAt": "2026-11-20T09:30:00.000Z", "models": [{ "value": "default", "displayName": "Default (recommended)", "description": "…", "resolvedModel": "claude-opus-5-5", "supportsEffort": true, "supportedEffortLevels": ["low", "medium", "high", "xhigh", "max"] }, …] } }
```
Parsed with a loose zod object (`settingsFileSchema`; other keys kept) by the SettingsStore only. Saved atomically. Folders default to `[<repo>/sessions]`. `quizLength` is an integer from 1 to 8; missing or not fitting, 4 is used. `grillFormats` is a non-empty list of distinct formats from `open`, `single`, `multiple`; missing or not fitting, `["open"]` is used. `textSize` is one of `small`, `normal`, `large`, `extraLarge`; missing or not fitting, `normal` is used. `model` is the chosen Model list row's `value` as the list gave it (an id or an alias such as `default`), `effort` one of `low`, `medium`, `high`, `xhigh`, `max`: both are resolved against the list each time they are read, so a Model the list no longer offers or an Effort the Model lacks never reaches a call. `modelList` (`{updatedAt, models: ModelInfo[]}`, at least one row, `updatedAt` an ISO time) is what the last "Update models" (`POST /api/settings/models`) saved, rows as `listModels()` gave them; missing or not fitting, the built-in list (Opus 5.5 at `high`) is used. The Language isn't saved here: each launch starts in English (a `language` key an older version wrote is kept and never read).
- **add:** absolute path only ("Give the folder's full path, e.g. D:\Study\Sessions"); refuse a folder containing `session.json` ("one Session's own folder"); create it; check it's writable; add and open.
- **select:** must be listed and still exist ("… no longer exists. Remove it from the list, or add it again.").
- **remove:** forget only; never the last ("The list needs at least one folder."); removing the open one opens the first remaining.
- Any change refused while busy: "Claude is still working on a Session; switch folders once it's done." Checked again once the change is saved: a command that started during the save takes the change back (saved again as it was) and the same refusal is answered; nothing is awaited between that check and the switch.
- **Browse:** `powershell.exe -STA` running a `FolderBrowserDialog` owned by a `TopMost` form (so it doesn't hide behind the browser), description "Choose a folder to keep Sessions in" (in the Language), UTF-8 output, 10-minute timeout; returns the path or null.
- `SESSIONS_DIR` env → fixed folder, `lockedReason` shown in the bar.

## 2.5 HTTP API

Routes not about one Session live outside `/api/sessions/` so no Session name collides with them.

| Method & path | Body / query | Returns |
|---|---|---|
| `GET /api/sessions` | | `HomeData { sessions, damagedFolders, takenNames, sessionsRoot, sessionsFolders }` |
| `POST /api/sessions` | multipart: `files[]`, `name`, `directions`, `startWith`, `copiedFrom?`, `keptFileNames[]`, `fetchedItems[]` (each `{id, name, address?}` as JSON: the address the form showed, taken only when the fetched-pages store found that content there), `webLinks[]` (each `{address, reach, clicks?}` as JSON) | `SessionView` (201). Starts the Mode's `start` command in the background. |
| `GET /api/sessions/:id` | | `SessionView` |
| `POST /api/sessions/:id/commands` | `SessionCommand` JSON | `SessionView` after the command |
| `GET /api/sessions/:id/events` | | SSE: first `{type:"view"}` immediately, then every `view`, or `{type:"removed"}` (stream ends) |
| `DELETE /api/sessions/:id?deleteFolder=true\|false` | | 204 |
| `GET /api/sessions/:id/copy-prefill` | | `{ copiedFrom, suggestedName, directions, files:[{name,sha256,address?,words?}], webLinks: [{address, reach, clicks?}] }` (`words`: `countWords` of the Document's extracted text, or of its copy when read as it is; none for a PDF) |
| `GET /api/sessions/:id/documents/:fileName?as=original\|text\|pdf` | | the file for the source viewer |
| `GET /api/sessions/:id/docs/<path>` | | a Document copy or PDF export (links from saved Lessons) |
| `GET /api/sessions/:id/learn/<path>` | | saved Lesson/reference HTML or CSS (`assets/lesson.css` with the Text size's `@media screen` rules appended, except at Normal), with CSP `default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:` |
| `GET /api/removed-sessions` | | `{ sessions }` |
| `POST /api/restore` | `{sessionId}` or `{externalFolder}` | `SessionView` |
| `POST /api/documents/check` | `{ files:[{name, sha256}] }` | per file `conversion: none\|cached\|needed`, `problem?` |
| `POST /api/sessions-folders` | `{type:"select"\|"add"\|"remove", folder}` | `SessionsFolders { folders, currentFolder, lockedReason? }` |
| `POST /api/sessions-folders/browse` | | `{ folder: string \| null }` |
| `GET /api/settings` | | `Settings { language: "en"\|"zh", quizLength: 1–8, grillFormats: ("open"\|"single"\|"multiple")[], textSize: "small"\|"normal"\|"large"\|"extraLarge", model, effort?, modelList: { updatedAt: string\|null, models: { value, displayName, description, resolvedModel?, supportsEffort, supportedEffortLevels }[] } }`: `model` and `effort` as resolved (no `effort` when none is sent); `updatedAt` null for the built-in list |
| `PUT /api/settings` | `{ language?, quizLength?, grillFormats?, textSize?, model?, effort? }`, at least one | `Settings` after the change: `quizLength`, `grillFormats` (at least one format, each once), `textSize`, `model` and `effort` saved in settings.json in one save, the Language held until the app is closed, not saved. A `model` on its own is saved with the Effort the fallback gives it (`effortFor`). The SettingsStore decides what is saved (`saveChange`, `modelChangeOf`). Anything invalid is 400 "Invalid request." and changes nothing, the Language too: a `model` not in the Model list, an `effort` the Model (the new one, else the current one) doesn't support |
| `POST /api/settings/models` | | "Update models": `ModelsUpdated` = `Settings` plus `notice?: { from, to }`. Runs `runner.listModels()` and saves, in one save, `modelList` (`{ updatedAt: now, models }`) with the Model and Effort resolved against it (`saveModelList`, `modelListChange`): `model` only if one was saved, `effort` only if one was saved (absent when it resolves to none). A saved `model` the list no longer offers is switched to the default row (else the first), and `notice` names it (`from`: its `displayName` in the list before, else its value) and the new one (`to`: its `displayName`). Waits behind no Session call; a running call keeps the Model it started with. A listing that fails, takes over 60 s ("Claude didn't list the models within 60 seconds.", `server.modelListTimedOut`), or offers no models ("Your Claude login offered no models.", `server.noModelsOffered`), is 502 `{ error: <its message> }` and saves nothing; the app's own messages are in the Language |
| `POST /api/crawls` | `{ url, maxPages?, reach?, clicks? }` (maxPages 1–200, default 50; reach `"under"` (default) or `"linked"`; clicks 1–3, default 2 for `"linked"`) | `CrawlView` (201), running; a link that isn't an http/https address is 400, worded in the Language |
| `GET /api/crawls/:id` | | `CrawlView` (each with the request's `reach`, and `clicks` for `"linked"`): `running {found, fetching, rendering}` (`rendering`: reading pages with the browser, from the first render on) \| `done`/`stoppedAtLimit`/`cancelled {items: FoundItem[], duplicates, onlyStartPage, noBrowser}` (`duplicates`: items left out because an earlier one has their content; the limit counts them; `onlyStartPage`: an Under-this-address crawl ended `done` with its start page fetched (readable or not; a failed start page gets no hint) and no other item listed readable (so a `?query` copy of the start page with nothing readable doesn't hide it), for the form's hint; `noBrowser`: a page needed rendering and neither Edge nor Chrome was found) \| `refused {refusal}` |
| `GET /api/crawls/:id/events` | | SSE: the `CrawlView` now, then at each change; the stream ends after the ended view |
| `POST /api/crawls/:id/cancel` | | the ended `CrawlView`, keeping what was found |
| `POST /api/page-sets/save` | `{ folder, webLinks: WebLink[], items: [{id, name, address?}] }` (at least one item) | `{ folder (full path), added, replaced, kept }`; a refused folder is 400, worded in the Language. Allowed while Claude is working; never fetches |
| `POST /api/page-sets/open` | `{ folder }` | `{ folder (full path), webLinks: WebLink[], items: FoundItem[] }`: the Page set's pages put into the fetched-pages store, so Start takes them as `fetchedItems` (with the store's address) and their `webLinks` with them; not a Page set → 400 "This folder isn't a Page set." Never fetches |
| `POST /api/page-sets/browse` | | `{ folder: string \| null }`: the Windows folder picker, "Choose a folder for the Page set" in the Language (for saving and for adding a Page set) |
| `POST /api/page-sets/reveal` | `{ folder }` | 204 once Explorer is asked to open it; a folder without a `page-set.json` is 400 (Explorer would run a program given in its place) |

`FoundItem { id (content hash) | null, name, address, type | null, words | null, readable, problem?, alreadyFetched }`.

Errors: `{ error: string }`. `SessionNotFoundError`, `CrawlNotFoundError` → 404; name, document, Web link, invalid-folder, sessions-folder, Page set errors → 400; rule errors (`GrillRuleError`, `LearnRuleError`, `SessionRuleError`) → 409; `ZodError` → 400 "Invalid request."; else 500.

Served files use `x-content-type-options: nosniff`; only PDF/TXT/MD/extracted text get viewer content types, anything else downloads (no Document ever runs as a web page).

### Commands (`SessionCommand.type`)
- **Shared:** `updateBriefing {ideas:[{id?, title, description}]}`, `renameSession {title}`, `setDirections {directions}` (trimmed, ≤2000, any Stage; queued behind a running call), `editGlossaryTerm {term, newTerm, definition}`, `deleteGlossaryTerm {term}`, `addNote {text, ideaId?}`, `editNote {noteId, text, ideaId?}`, `deleteNote {noteId}`, `translateSession` (no arguments: translates every piece missing in the current Language, the Briefing first; refused with 409 when none is).
- **Grill:** `start`, `acceptBriefing`, `answer {questionId, answer?, picked?}` (`answer`, the text, for an Open answer, graded by Claude; `picked`, option indexes, for a choice Question, checked by the app with no Claude call and no busy message: Single exactly one, Multiple at least one, each a valid option picked once; the wrong one for the Question's format, or a closed Question, is a 409 rule error), `hint {questionId}`, `giveUp {questionId}` (on a choice Question no Claude call: its explanation is the feedback), `nextRound`, `sideQuestion {question}`, `simplify {target: {kind:"briefing"} | {kind:"feedback", questionId} | {kind:"sideAnswer", sideQuestionIndex}}`, `writeSummary`, `startOver`, `compact`, `clearSideQuestions`.
- **Learn:** `learnStart`, `learnAcceptBriefing {ideaId?}`, `openLesson {ideaId?}`, `answerQuiz {lessonNumber, questionIndex, chosenIndexes}`, `openReviewLesson`, `learnSideQuestion {question}`, `learnSimplify {sideQuestionIndex}`, `regenerateLesson {lessonNumber}`, `addAnswerToLesson {lessonNumber, sideQuestionIndex}`, `learnStartOver`, `learnCompact`, `learnClearSideQuestions`.

Busy messages: "Reading documents…", "Looking for your ideas in the documents…", "Building Round 1…" / "Building the next round…" / "Building the Final round…", "Grading…", "Thinking of a hint…", "Explaining…", "Asking Claude…", "Simplifying…", "Writing your summary…", "Compacting Claude's memory of this Grill…", "Writing your lesson…", "Writing your review lesson…", "Writing your lesson again…", "Rewriting your lesson with that answer…", "Translating N of M…" (piece N of the M missing).

## 2.6 Safety rules
- Every Session id must pass the name rules and resolve **directly** inside the Sessions folder; every file path must resolve inside the Session (or its `learn/`) folder, else 404.
- Dropped file names: keep only the base name, replace control chars and `<>:"|?*`, strip trailing dots/spaces; same name twice → `name (2).ext`; same content twice → rejected.
- Delete with folder also removes `~/.claude/projects/<cwd with every non-alphanumeric char → "-">` (case-insensitive match). `CLAUDE_CONFIG_DIR` overrides `~/.claude`. Start over deletes just `<sdkSessionId>.jsonl` and `<sdkSessionId>/` there.
- Claude only gets the `Read` tool. Lesson text from Claude goes through the safe renderer (escape everything, then allow only a tiny markup set).
- Only the server fetches the web, through the WebFetcher: http/https only, never this computer's or link-local addresses (checked on every redirect hop, and each hop connects only to the addresses checked), robots.txt obeyed. Claude never fetches. A public Notion site's pages are read first from Notion's page data (NotionPages, ADR 0009): posts to Notion's own `app.notion.com/api/v3` through the WebFetcher under the same address rules and User-Agent, no token or cookie, at most 2000 blocks a page, each page after the crawl's pause and with its 429 back-off; Notion's robots.txt doesn't disallow `/api/v3`, and the interface is unofficial, so anything unexpected falls back to the browser. Pages built by JavaScript are rendered by the server in the installed Edge or Chrome (the PageRenderer, ADR 0008), which runs the site's scripts on this computer, so it is locked down: every request it makes, redirects and web sockets included, goes through the server's checking proxy under the same address rules, pinned to the addresses checked; a fresh temporary profile each launch (never the learner's sign-ins or cookies); no images, media, fonts or service workers; it never navigates away from the page once loaded. A Session's addresses (Web links, Documents' `address`) must be http/https, so no link built from one can run script. A fetched item is found by its content hash only, so an id from a request never reaches outside the fetched-pages folder; its address from a request is taken only when the fetched-pages store found that content there (`fetched-found-at`), else the store's own is used.
- A Page set is written only inside the folder chosen: file names made safe as Document names are, every path in `page-set.json` checked as it is read, and each write checked to resolve inside the folder. It is never saved as a Sessions folder itself, nor at or below a Session's folder, nor into a folder holding other files; a folder in a Sessions folder may hold one, and the home page leaves it out of the Sessions list. "📂 Open folder" opens only a folder holding a `page-set.json`, as Explorer would run a program given in a folder's place.
