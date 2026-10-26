# 04: Sessions from fetched pages

**What to build:** Creating a Session accepts fetched items by id, beside dropped and kept files. Each becomes a Document with its address, and the Session records its Web links. Start never fetches again. Copy keeps web Documents and prefills the links. The Briefing asks for ideas that span Documents when there are many. Saved Lesson citations show a web Document's address. Spec: `.scratch/web-link/spec.md` (Modules: Session creation, Copy prefill, Saved Lesson pages; defaults on the Briefing line).

**Blocked by:** 03 (the store and item ids)

**Status:** ready-for-agent

- [x] The create request takes fetched items `{ id, name, address }`; Ingest reads their bytes from the fetched-pages store (an unknown id is refused) and treats them like files (same batch rules, cache, names)
- [x] Document records gain an optional address; the Session gains its Web links (the links given); old records load unchanged
- [x] Copy prefill returns the Web links; kept web Documents keep their addresses
- [x] Briefing prompt: with more than 12 Documents, one line asking for Key ideas that span the Documents rather than one per Document; unchanged otherwise
- [x] Saved Lesson pages: a web Document's citation shows its address beside the offline-text link
- [x] Product guide out-of-scope line reworded (spec Q10); architecture and UI guides updated for the new modules and routes
- [x] API-seam tests: a Session from fetched items only and mixed with files; no fetch at Start; Copy; the Briefing line at 13 Documents and not at 12; a saved Lesson page citing a web Document

## Comments

- 2026-10-25: Done (branch `web-link-04`). Notes:
  - **Create request** (`POST /api/sessions`, multipart), two new repeated parts:
    - `fetchedItems`: each one item as JSON `{ id, name, address }` (`fetchedItemSchema`, `type FetchedItem` in `shared/schemas.ts`). `id` is the FoundItem's id, `name` the name the form shows, `address` the FoundItem's `address`, which must be http/https.
    - `webLinks`: each link as given (`webAddressSchema` = `z.url({ protocol: /^https?$/ })`).
    - A part that isn't JSON or doesn't fit, or a link or address that isn't http/https → 400 "Invalid request.".
  - **Where the bytes are read:** in `SessionStore.create` (`fetchedDocuments`), not inside Ingest. The store already reads a Copy's kept Documents the same way, and it has the Language for the refusal. `createSessionStore(sessionsFolder, claudeConfigDir, ingest, fetchedPages, language)` gets the app's one `FetchedPagesStore` from `createApp` through `openSessionsFolder`. Per item:
    - It calls `fetchedPages.read(id)`. Null (unknown, or not a 64-hex hash) → 400 `server.web.notFetched(name)`, "Gone.html isn't among the fetched pages any more. Find the pages again." / "Gone.html 已不在抓取过的网页里了。请重新查找网页。".
    - Otherwise it builds a `DroppedDocument { fileName: name, bytes, address, charset: charsetOfContentType(page.contentType) }`. `DroppedDocument` gained `address?`, which Ingest copies onto the Document.
    - When the name's extension doesn't give the stored type, the type's extension is added.
    - The batch is kept, then dropped, then fetched, so on a name clash the dropped file keeps the plain name ("notes.txt", then the fetched "notes (2).txt").
    - Every batch rule applies. That includes **same content → refused**: "X has the same content as Y."
    - Start never fetches. The store alone is enough, also after a restart (tested with the fake site emptied).
  - **Records:**
    - `SessionDocument.address?` (http/https).
    - `Session.webLinks?`, written only when links were given, so a Session from files has no `webLinks` key. Old records parse unchanged.
  - **Copy prefill:** `{ …, files: [{ name, sha256, address? }], webLinks: string[] }`, where `webLinks` is `[]` when there are none. A kept web Document keeps its `address` (the `keptFileNames` path). Known gap: a kept GBK page with no `<meta>` that has to be converted again (cache cleared or HTML converter bumped) is read as UTF-8, because the charset isn't recorded on the Document. The cache normally holds it.
  - **Briefing:** with more than 12 Documents (`maxDocumentsForIdeaEach` in `server/claude/modeSteps.ts`), this line comes right after the `- ideas:` line: `- With this many documents, choose key ideas that span the documents rather than one idea per document.` Prompts stay English, as all prompts do. `guidance/03-CLAUDE-INTEGRATION.md` §3.6 says so.
  - **Saved Lesson pages:** `citationLink` adds `<span class="address">🌐 https://…</span>` straight after a web Document's citation (link or span). Decision: the address is shown as text, not a link, so the page needs nothing online. Styled in `lesson.css`.
  - **Guides:**
    - Product §1.4 out-of-scope now reads "research (Claude never searches the web itself; the learner may add pages from a link they give)", and §1.3's saved-files line mentions the address.
    - Architecture: folder tree, the seams diagram, rows for WebFetcher, Crawler, Crawls and FetchedPagesStore, SessionStore/Ingest updated, Session shape, a "Fetched pages" on-disk section, the crawl routes, the create and prefill fields, errors, and a safety rule.
    - UI §4.3 and the Copy banner line.
  - **Ticket 05:**
    - Send each ticked item as `form.append("fetchedItems", JSON.stringify({ id, name, address }))` and each link as `form.append("webLinks", link)`. Send only ticked items with a non-null `id`.
    - Leave out an item whose `id` equals a dropped file's or a kept file's `sha256` before Start, or the server refuses the batch. This matters after Copy + Find pages again, when unchanged pages come back with the kept Documents' hashes.
    - `CopyPrefill.webLinks` prefills the link row, and `files[].address` marks kept web Documents.
    - The source viewer's original-page link reads `session.files[i].address`.
  - Tests: `server/api/webSessions.test.ts` (new), plus `briefing.test.ts` (12 vs 13 Documents) and `copy.test.ts` (prefill `webLinks: []`). `testApp.ts` gained `crawlToEnd(app, url)`, and `postSession` gained `fetchedItems` and `webLinks`.
