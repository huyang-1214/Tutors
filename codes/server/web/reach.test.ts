import { describe, expect, it } from "vitest";
import { reachOf } from "./reach";

describe("a Web link's Reach", () => {
  const link = new URL("https://x.notion.site/Course-abc");

  it("Under this address is the link's scope, at any clicks, its pages' links always followed", () => {
    const under = reachOf(new URL("https://x.com/guide/intro.html"), "under");
    expect(under.fetches(new URL("https://x.com/guide/part/two.html"), 7)).toBe(true);
    expect(under.fetches(new URL("https://x.com/other.html"), 1)).toBe(false);
    expect(under.follows(7)).toBe(true);
  });

  it("Linked from this page fetches the same site at any path, within its clicks", () => {
    const linked = reachOf(link, "linked", 2);
    expect(linked.fetches(link, 0)).toBe(true);
    expect(linked.fetches(new URL("https://x.notion.site/Sub-page-def"), 1)).toBe(true);
    expect(linked.fetches(new URL("https://x.notion.site/files/manual.pdf?v=2"), 2)).toBe(true);
    expect(linked.fetches(new URL("https://x.notion.site/Grandchild-ghi"), 3)).toBe(false);
  });

  it("Linked from this page follows a page's links only short of its clicks", () => {
    const linked = reachOf(link, "linked", 2);
    expect(linked.follows(0)).toBe(true);
    expect(linked.follows(1)).toBe(true);
    expect(linked.follows(2)).toBe(false);
    expect(reachOf(link, "linked", 1).follows(1)).toBe(false);
    expect(reachOf(link, "linked", 3).follows(2)).toBe(true);
  });

  it("Linked from this page goes 2 clicks unless told", () => {
    const linked = reachOf(link, "linked");
    expect(linked.fetches(new URL("https://x.notion.site/b"), 2)).toBe(true);
    expect(linked.fetches(new URL("https://x.notion.site/c"), 3)).toBe(false);
  });

  it("Linked from this page leaves out other schemes, hosts (subdomains too) and ports", () => {
    const linked = reachOf(link, "linked", 3);
    expect(linked.fetches(new URL("http://x.notion.site/Sub-page"), 1)).toBe(false);
    expect(linked.fetches(new URL("https://www.notion.so/Sub-page"), 1)).toBe(false);
    expect(linked.fetches(new URL("https://y.x.notion.site/Sub-page"), 1)).toBe(false);
    expect(linked.fetches(new URL("https://x.notion.site:8443/Sub-page"), 1)).toBe(false);
    expect(linked.fetches(new URL("https://X.NOTION.SITE:443/Sub-page"), 1)).toBe(true);
  });
});
