# 04: Sessions from fetched pages

**What to build:** Creating a Session accepts fetched items by id, beside dropped and kept files. Each becomes a Document with its address, and the Session records its Web links. Start never fetches again. Copy keeps web Documents and prefills the links. The Briefing asks for ideas that span Documents when there are many. Saved Lesson citations show a web Document's address. Spec: `.scratch/web-link/spec.md` (Modules: Session creation, Copy prefill, Saved Lesson pages; defaults on the Briefing line).

**Blocked by:** 03 (the store and item ids)

**Status:** ready-for-agent

- [ ] The create request takes fetched items `{ id, name, address }`; Ingest reads their bytes from the fetched-pages store (an unknown id is refused) and treats them like files (same batch rules, cache, names)
- [ ] Document records gain an optional address; the Session gains its Web links (the links given); old records load unchanged
- [ ] Copy prefill returns the Web links; kept web Documents keep their addresses
- [ ] Briefing prompt: with more than 12 Documents, one line asking for Key ideas that span the Documents rather than one per Document; unchanged otherwise
- [ ] Saved Lesson pages: a web Document's citation shows its address beside the offline-text link
- [ ] Product guide out-of-scope line reworded (spec Q10); architecture and UI guides updated for the new modules and routes
- [ ] API-seam tests: a Session from fetched items only and mixed with files; no fetch at Start; Copy; the Briefing line at 13 Documents and not at 12; a saved Lesson page citing a web Document

## Comments
