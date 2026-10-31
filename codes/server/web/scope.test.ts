import { describe, expect, it } from "vitest";
import { scopeFolderOf } from "../../shared/webLinks";
import { extractLinks } from "./links";
import { normalisedAddress, reachOf, scopeOf } from "./scope";

describe("a Web link's scope", () => {
  const scope = scopeOf(new URL("https://x.com/guide/intro.html"));

  it("is the link's path up to and including its last /", () => {
    expect(scope.contains(new URL("https://x.com/guide/other.html"))).toBe(true);
    expect(scopeOf(new URL("https://x.com/guide/")).contains(new URL("https://x.com/guide/a/b.html"))).toBe(true);
    expect(scopeOf(new URL("https://x.com")).contains(new URL("https://x.com/anything/at/all"))).toBe(true);
  });

  it("takes a last segment with no extension as a folder, holding the folder and the link itself", () => {
    const docs = scopeOf(new URL("https://x.com/docs?lang=en"));
    expect(docs.contains(new URL("https://x.com/docs"))).toBe(true);
    expect(docs.contains(new URL("https://x.com/docs?lang=en"))).toBe(true);
    expect(docs.contains(new URL("https://x.com/docs/start/a.html"))).toBe(true);
    expect(docs.contains(new URL("https://x.com/docsearch"))).toBe(false);
    expect(docs.contains(new URL("https://x.com/other.html"))).toBe(false);
  });

  it("is told to the learner as the folder's address", () => {
    expect(scopeFolderOf(new URL("https://x.com/docs?lang=en#top")).href).toBe("https://x.com/docs/");
    expect(scopeFolderOf(new URL("https://x.com/guide/intro.html")).href).toBe("https://x.com/guide/");
    expect(scopeFolderOf(new URL("https://x.com/guide/")).href).toBe("https://x.com/guide/");
    expect(scopeFolderOf(new URL("https://x.com")).href).toBe("https://x.com/");
  });

  it("holds pages on the same scheme, host and port under that path", () => {
    expect(scope.contains(new URL("https://x.com/guide/"))).toBe(true);
    expect(scope.contains(new URL("https://x.com/guide/part/two.html?page=2"))).toBe(true);
    expect(scope.contains(new URL("https://X.COM:443/guide/a.html"))).toBe(true);
  });

  it("leaves out other paths, schemes, hosts and ports", () => {
    expect(scope.contains(new URL("https://x.com/guidebook/a.html"))).toBe(false);
    expect(scope.contains(new URL("https://x.com/guide"))).toBe(false);
    expect(scope.contains(new URL("https://x.com/other/a.html"))).toBe(false);
    expect(scope.contains(new URL("http://x.com/guide/a.html"))).toBe(false);
    expect(scope.contains(new URL("https://www.x.com/guide/a.html"))).toBe(false);
    expect(scope.contains(new URL("https://x.com:8443/guide/a.html"))).toBe(false);
  });
});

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

describe("normalising a link", () => {
  const base = "https://x.com/guide/intro.html";

  it("resolves relative links and drops the fragment, keeping the query", () => {
    expect(normalisedAddress("part2.html#top", base)).toBe("https://x.com/guide/part2.html");
    expect(normalisedAddress("../about.html", base)).toBe("https://x.com/about.html");
    expect(normalisedAddress("/guide/?page=2#x", base)).toBe("https://x.com/guide/?page=2");
    expect(normalisedAddress("//X.com:443/guide/a.html", base)).toBe("https://x.com/guide/a.html");
  });

  it("refuses links that aren't http or https, and nonsense", () => {
    expect(normalisedAddress("mailto:me@x.com", base)).toBeNull();
    expect(normalisedAddress("javascript:void(0)", base)).toBeNull();
    expect(normalisedAddress("http://[nonsense", base)).toBeNull();
  });
});

describe("extracting links from a page", () => {
  const base = "https://x.com/guide/intro.html";
  const utf8 = (html: string): Uint8Array => new TextEncoder().encode(html);
  // "中文" in GBK.
  const gbkChinese = [0xd6, 0xd0, 0xce, 0xc4];
  const chineseLink = "https://x.com/guide/%E4%B8%AD%E6%96%87.html";

  it("reads the page in the charset its server declared, so non-ASCII links come out right", () => {
    const page = new Uint8Array([...utf8(`<a href="`), ...gbkChinese, ...utf8(`.html">中文</a>`)]);
    expect(extractLinks(page, base, "gbk")).toEqual([chineseLink]);
  });

  it("else in the charset its <meta> declares", () => {
    const page = new Uint8Array([
      ...utf8(`<head><meta charset="gbk"></head><body><a href="`),
      ...gbkChinese,
      ...utf8(`.html">x</a></body>`),
    ]);
    expect(extractLinks(page, base)).toEqual([chineseLink]);
  });

  it("finds every <a href> and <area href> in order, resolved and without fragments", () => {
    const html = `<p><a href="part2.html">Two</a> <A HREF='part3.html#s'>Three</A>
      <a class="x" href=part4.html>Four</a> <area href="map.html"> <a name="anchor">none</a>
      <a href="#top">top</a></p>`;
    expect(extractLinks(utf8(html), base)).toEqual([
      "https://x.com/guide/part2.html",
      "https://x.com/guide/part3.html",
      "https://x.com/guide/part4.html",
      "https://x.com/guide/map.html",
      "https://x.com/guide/intro.html",
    ]);
  });

  it("decodes entities in the address and honours <base href>", () => {
    const html = `<head><base href="https://x.com/guide/v2/"></head><a href="page?a=1&amp;b=2">p</a>`;
    expect(extractLinks(utf8(html), base)).toEqual(["https://x.com/guide/v2/page?a=1&b=2"]);
  });

  it("reads malformed markup as a browser would", () => {
    const html = `<p title="a > b"><a title="x>y" href="one.html">One<li><a href = "two.html" >Two</ul>`;
    expect(extractLinks(utf8(html), base)).toEqual(["https://x.com/guide/one.html", "https://x.com/guide/two.html"]);
  });

  it("skips links in comments and scripts, and links that aren't http or https", () => {
    const html = `<!-- <a href="old.html"> --><script>var s = '<a href="js.html">';</script>
      <a href="mailto:me@x.com">mail</a><a href="new.html">new</a>`;
    expect(extractLinks(utf8(html), base)).toEqual(["https://x.com/guide/new.html"]);
  });
});
