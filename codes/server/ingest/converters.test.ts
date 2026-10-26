import { describe, expect, it } from "vitest";
import { charsetOfContentType, readHtmlPage } from "./converters";

const text = (content: string): Uint8Array => new TextEncoder().encode(content);

describe("an HTML page's main text", () => {
  it("keeps only <main>, dropping the menus, header, footer, sidebar and forms around it", () => {
    const page = [
      "<!doctype html><html><head><title>Clouds | Weather guide</title></head><body>",
      '<header><a href="/">Weather guide</a></header>',
      "<nav><ul><li>Home</li><li>Rain</li></ul></nav>",
      "<main><h1>Clouds</h1><p>Clouds are water droplets.</p>",
      '<div role="navigation">Previous | Next</div>',
      "<aside>Related: Fog</aside><h2>Kinds</h2><ul><li>Cirrus</li><li>Stratus</li></ul></main>",
      '<form><label>Sign up <input name="email"></label><button>Go</button></form>',
      "<footer>© Weather guide</footer></body></html>",
    ].join("\n");

    expect(readHtmlPage(text(page)).text).toBe(
      [
        "# Clouds | Weather guide",
        "",
        "# Clouds",
        "",
        "Clouds are water droplets.",
        "",
        "## Kinds",
        "",
        "-   Cirrus",
        "-   Stratus",
        "",
      ].join("\n"),
    );
  });

  it("keeps the page's articles when it has no <main>, with their own header but not the site's", () => {
    const page = [
      "<html><head><title>Weather news</title></head><body>",
      "<header>Weather guide</header><div class='menu'><a href='/'>Home</a></div>",
      "<article><header><h2>Fog lifts</h2></header><p>By noon.</p><footer>Tags: fog</footer></article>",
      "<p>Between the articles.</p>",
      "<article><h2>Rain returns</h2><p>By night.</p></article>",
      "<footer>© Weather guide</footer></body></html>",
    ].join("");

    expect(readHtmlPage(text(page)).text).toBe(
      [
        "# Weather news",
        "",
        "## Fog lifts",
        "",
        "By noon.",
        "",
        "Tags: fog",
        "",
        "## Rain returns",
        "",
        "By night.",
        "",
      ].join("\n"),
    );
  });

  it("keeps the whole body without <main> or <article>, still dropping the chrome", () => {
    const page = [
      "<title>Dew</title><nav>Home | Rain</nav><div role='banner'>Weather guide</div>",
      "<p>Dew forms at night.</p><div role='contentinfo'>© Weather guide</div><!-- built 2026 -->",
    ].join("");

    expect(readHtmlPage(text(page))).toEqual({ title: "Dew", text: "# Dew\n\nDew forms at night.\n", words: 4 });
  });

  it("names a title-less page by its first heading, without repeating that heading", () => {
    const page = "<body><p>Intro.</p><h2>Hail <em>stones</em></h2><p>Ice falls.</p></body>";

    expect(readHtmlPage(text(page))).toEqual({
      title: "Hail stones",
      text: "Intro.\n\n## Hail _stones_\n\nIce falls.\n",
      words: 5,
    });
  });

  it("has no title when the page has neither a <title> nor a heading", () => {
    expect(readHtmlPage(text("<p>Just text.</p>"))).toEqual({ title: null, text: "Just text.\n", words: 2 });
  });

  it("doesn't repeat a title the main text's first heading already says", () => {
    const page = "<title> Snow\n</title><main><h1>Snow</h1><p>Flakes.</p></main>";

    expect(readHtmlPage(text(page)).text).toBe("# Snow\n\nFlakes.\n");
  });

  it("puts an image's alt text in its place, and nothing for an image without one", () => {
    const page = [
      '<main><p>See<img src="a.png" alt=" A cumulus\n cloud ">here.</p>',
      '<p><img src="b.png" alt=""><img src="c.png">Done.</p></main>',
    ].join("");

    expect(readHtmlPage(text(page)).text).toBe("See A cumulus cloud here.\n\nDone.\n");
  });

  it("keeps a page wrapped in one form, dropping only its controls", () => {
    const page = [
      "<body><form action='/wiki.aspx'><input type='hidden' name='state' value='x'>",
      "<main><h1>Team wiki</h1><p>How we deploy.</p></main><button>Save</button></form></body>",
    ].join("");

    expect(readHtmlPage(text(page)).text).toBe("# Team wiki\n\nHow we deploy.\n");
  });

  it("counts the main text's words, not the title's or Markdown's marks, a Han character as a word", () => {
    const page = [
      "<title>A long page title</title><main><h2>Rain</h2><ul><li>Light rain</li><li>Heavy rain</li></ul>",
      "<p>雨水</p><table><tr><th>Site</th></tr><tr><td>North</td></tr></table></main>",
    ].join("");

    // Rain, Light rain, Heavy rain, 雨, 水, Site, North.
    expect(readHtmlPage(text(page)).words).toBe(9);
  });
});

describe("an HTML page's encoding", () => {
  // "水循环" (water cycle) in GBK.
  const gbkWaterCycle = [0xcb, 0xae, 0xd1, 0xad, 0xbb, 0xb7];
  const page = (head: string): Uint8Array =>
    new Uint8Array([...text(`<html><head>${head}</head><body><p>`), ...gbkWaterCycle, ...text("</p></body></html>")]);

  it.each([
    ["<meta charset>", '<meta charset="gbk">'],
    ["http-equiv", '<meta http-equiv="Content-Type" content="text/html; charset=GB2312">'],
  ])("reads a GBK page by its %s", (_case, head) => {
    expect(readHtmlPage(page(head)).text).toBe("水循环\n");
  });

  it("reads the page in the caller's charset over the page's own <meta>", () => {
    expect(readHtmlPage(page('<meta charset="utf-8">'), "gbk").text).toBe("水循环\n");
  });

  it("falls back to the page's <meta>, then to UTF-8, past a charset the platform doesn't know", () => {
    expect(readHtmlPage(page('<meta charset="gbk">'), "no-such-charset").text).toBe("水循环\n");
    expect(readHtmlPage(text("<p>水循环</p>"), "no-such-charset").text).toBe("水循环\n");
  });

  it("reads Big5 and Shift_JIS pages too", () => {
    const chinese = new Uint8Array([...text('<meta charset="big5"><p>'), 0xa4, 0xa4, 0xa4, 0xe5]);
    const japanese = new Uint8Array([...text("<p>"), 0x93, 0xfa, 0x96, 0x7b]);

    expect(readHtmlPage(chinese).text).toBe("中文\n");
    expect(readHtmlPage(japanese, "shift_jis").text).toBe("日本\n");
  });

  it("reads the charset of a Content-Type header", () => {
    expect(charsetOfContentType('text/html; charset="GBK"')).toBe("GBK");
    expect(charsetOfContentType("text/html")).toBeUndefined();
  });
});
