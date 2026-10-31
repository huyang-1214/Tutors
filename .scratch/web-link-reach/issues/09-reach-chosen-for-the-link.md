# 09: Reach chosen for the link, and "Find linked pages instead"

**What to build:** The learner twice ended up with only the start page because Reach defaulted to Under this address. While the address is typed, the dialog's Reach switches to Linked from this page for a `*.notion.site` address or any address whose path doesn't end in "/" (the learner can change it back, and a change they made by hand is kept for that address). The "Nothing found under this address" hint becomes a button, **"Find linked pages instead"**, that crawls the same link again with Linked from this page (2 clicks) and replaces the result. Spec: `.scratch/web-link-reach/spec.md` (settled Q23, amending Q11's default).

**Blocked by:** none

**Status:** ready-for-agent

- [x] The rule as a pure function in `shared/` (address → suggested Reach), unit-tested: `https://x.notion.site/Page-<id>` → linked; `https://x.com/docs/` → under; `https://x.com/docs` → linked; `https://x.com/guide/intro.html` → linked; an invalid address → no change
- [x] Dialog row (`WebLinks.tsx` / `SavePagesDialog.tsx`): Reach follows the suggestion as the address changes until the learner picks a Reach by hand for it; Copy's "Find pages again…" keeps the copied link's own Reach
- [x] The hint row: text plus a button "Find linked pages instead" / Chinese, which re-crawls that link with Linked from this page and replaces the link's result in the list
- [x] Strings in English and Chinese; `guidance/04-UI.md` updated
- [x] Tests: component tests in both Languages for the suggestion, a hand-picked Reach kept, and the button re-crawling with Linked from this page

## Comments

- 2026-10-31: Done (branch `web-link-reach-09`). Notes:
  - **Rule** (`shared/webLinks.ts`): `suggestedReach(address)` → `"linked"` for a `*.notion.site` host or a path not ending in "/", `"under"` for a folder (a bare `https://x.com` has the path "/", so Under this address), `null` for anything `parseWebLink` refuses (not an address, not http/https, empty). Tests in the new `shared/webLinks.test.ts`.
  - **Row** (`useWebLinks` in `WebLinks.tsx`): the public `setAddress` sets the Reach to the suggestion unless it was picked by hand (`setReach`); a ref `reachPicked` remembers that. Where the ticket was silent ("kept for that address"): the pick is kept while the learner goes on editing the same link (fixing a typo doesn't undo it), and forgotten when the row is emptied, by the learner or by a crawl that ends (which clears the row), so the next link follows its own address again. A row opened with a link (a Copy's "Find pages again…") starts as picked, so it keeps the copied link's Reach. Clicks are untouched by the suggestion (2 unless changed).
  - **Button**: the hint is now "Nothing found under this address." / "这个地址下没有找到其他网页。" followed by a link button "Find linked pages instead" / "改为查找此网页链接到的网页" (`home.webLink.findLinkedInstead`), disabled while a crawl runs or while saving. `findLinked(link)` crawls the link's address again with Linked from this page, 2 clicks, and the page limit the first crawl had (`found.maxPages`, newly kept from the ended view) rather than the row's; the result replaces the link (`withLink`, same address). The row's address is left as it is. `find()` and `findLinked()` share one `crawl(request)`.
  - **Tests** (`SavePagesDialog.test.tsx`): the suggestion as an address is typed (Notion page, folder, page, then the request sent); a hand-picked Reach kept while typing and forgotten for the next link; a given link's own Reach kept as its address is edited; the button re-crawling with the first crawl's limit and replacing the result; "speaks Chinese about Reach" now covers the suggestion, a hand pick kept, and the button. The existing Reach tests (pick by hand, then type) pass unchanged.
  - Docs: `guidance/04-UI.md` (the row's Reach `<select>`, the hint and its button). Spec unchanged (Q23 already records it).
