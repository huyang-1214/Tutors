# 09: Reach chosen for the link, and "Find linked pages instead"

**What to build:** The learner twice ended up with only the start page because Reach defaulted to Under this address. While the address is typed, the dialog's Reach switches to Linked from this page for a `*.notion.site` address or any address whose path doesn't end in "/" (the learner can change it back, and a change they made by hand is kept for that address). The "Nothing found under this address" hint becomes a button, **"Find linked pages instead"**, that crawls the same link again with Linked from this page (2 clicks) and replaces the result. Spec: `.scratch/web-link-reach/spec.md` (settled Q23, amending Q11's default).

**Blocked by:** none

**Status:** ready-for-agent

- [ ] The rule as a pure function in `shared/` (address → suggested Reach), unit-tested: `https://x.notion.site/Page-<id>` → linked; `https://x.com/docs/` → under; `https://x.com/docs` → linked; `https://x.com/guide/intro.html` → linked; an invalid address → no change
- [ ] Dialog row (`WebLinks.tsx` / `SavePagesDialog.tsx`): Reach follows the suggestion as the address changes until the learner picks a Reach by hand for it; Copy's "Find pages again…" keeps the copied link's own Reach
- [ ] The hint row: text plus a button "Find linked pages instead" / Chinese, which re-crawls that link with Linked from this page and replaces the link's result in the list
- [ ] Strings in English and Chinese; `guidance/04-UI.md` updated
- [ ] Tests: component tests in both Languages for the suggestion, a hand-picked Reach kept, and the button re-crawling with Linked from this page
