# 05: The Web link in the new-Session form and the source viewer

**What to build:** Under the drop zone there's a new row: "🌐 Add pages from a link: [address] [Find pages]". It shows progress with Cancel, and the found items join the Documents list with tick boxes, sizes and "✓ already fetched / will be fetched". The list also shows the total size, with a warning above about 150,000 words. The name is suggested from the starting page's title, and Copy prefills the links. The source viewer offers "🌐 open the original page". Spec: `.scratch/web-link/spec.md` (Solution; Modules: Web form, Source viewer; settled Q6, Q15, Q20, Q22, Q25).

**Blocked by:** 03 (crawl API), 04 (create request and Copy prefill)

**Status:** ready-for-agent

- [ ] Link row with a page-limit field (50 default, up to 200); several links one after another; invalid links explained before crawling
- [ ] Progress "Found N pages…" with Cancel; "stopped at the limit", "This site asks not to be crawled" (with the hint to save pages and drop them in) shown
- [ ] Found items in the Documents list: tick box (unreadable and failed ones unticked, with their problem), name, address, words, ✓ already fetched / will be fetched; remove a whole link's items
- [ ] Total words; above ~150,000 words a warning on Start ("Claude may not read all of this; untick some pages") that still lets it go ahead
- [ ] Start sends ticked items with the files; enabled when at least one file or ticked item and no crawl running
- [ ] Name suggested from the starting page's title when there are no files
- [ ] Copy: links prefilled in the row (Find pages again to refresh); kept web Documents listed like kept files
- [ ] Source viewer: "🌐 open the original page" for a Document with an address (new tab, no referrer)
- [ ] All strings in both Languages; component tests in English and Chinese; busy rule unaffected

## Comments
