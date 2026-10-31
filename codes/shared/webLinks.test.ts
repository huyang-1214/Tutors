import { describe, expect, it } from "vitest";
import { suggestedReach } from "./webLinks";

describe("the Reach suggested for a typed address", () => {
  it.each([
    ["a Notion page", "https://x.notion.site/Page-0123456789abcdef0123456789abcdef", "linked"],
    ["a Notion site's home", "https://x.notion.site/", "linked"],
    ["a folder", "https://x.com/docs/", "under"],
    ["a site's home", "https://x.com", "under"],
    ["a path not ending in /", "https://x.com/docs", "linked"],
    ["a page", "https://x.com/guide/intro.html", "linked"],
  ])("is %s's: %s → %s", (_case, address, reach) => {
    expect(suggestedReach(address)).toBe(reach);
  });

  it.each([
    ["not an address", "x.com/docs"],
    ["not http or https", "ftp://x.com/docs"],
    ["nothing yet", ""],
  ])("is none when the address is %s", (_case, address) => {
    expect(suggestedReach(address)).toBeNull();
  });
});
