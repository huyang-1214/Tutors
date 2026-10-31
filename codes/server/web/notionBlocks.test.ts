import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readHtmlPage } from "../ingest/converters";
import { missingBlockIds, notionPageIdOf, notionPageOf, type NotionRecords } from "./notionBlocks";

const site = "https://study.notion.site";
const pageId = "11111111-1111-1111-1111-111111111111";

// Records as Notion sends them, each block's value wrapped twice (`{ spaceId, value: { value, role } }`), as Notion has
// since February 2026.
function records(...blocks: Array<{ id: string; type: string } & Record<string, unknown>>): NotionRecords {
  return Object.fromEntries(
    blocks.map((block) => [block.id, { spaceId: "s", value: { value: { alive: true, ...block }, role: "reader" } }]),
  );
}

// A page titled "Guide" holding the blocks, in order.
function pageOf(...blocks: Array<{ id: string; type: string } & Record<string, unknown>>) {
  const top = blocks.filter((block) => block.parent === undefined).map((block) => block.id);
  const all = records({ id: pageId, type: "page", properties: { title: [["Guide"]] }, content: top }, ...blocks);
  const page = notionPageOf(all, pageId, site);
  if (page === null) throw new Error("No page was made.");
  return page;
}

const title = (text: string) => ({ title: [[text]] });
// The main text the usual reading takes from the page's HTML.
const textOf = (html: string) => readHtmlPage(new TextEncoder().encode(html)).text;

describe("Notion blocks to HTML", () => {
  it("titles the page, as its <title> and an <h1>", () => {
    const page = pageOf({ id: "a", type: "text", properties: title("Hello there.") });
    expect(page.title).toBe("Guide");
    expect(page.html).toContain("<title>Guide</title>");
    expect(page.html).toContain("<h1>Guide</h1>");
    expect(textOf(page.html)).toBe("# Guide\n\nHello there.\n");
  });

  it("makes text, headings, dividers, quotes and code", () => {
    const page = pageOf(
      { id: "h1", type: "header", properties: title("Part one") },
      { id: "h2", type: "sub_header", properties: title("Section") },
      { id: "h3", type: "sub_sub_header", properties: title("Detail") },
      { id: "t", type: "text", properties: title("Some text.") },
      { id: "d", type: "divider" },
      { id: "q", type: "quote", properties: title("Said once.") },
      { id: "c", type: "code", properties: { title: [["SELECT 1 < 2;"]], language: [["SQL"]] } },
    );
    expect(textOf(page.html)).toBe(
      "# Guide\n\n## Part one\n\n### Section\n\n#### Detail\n\nSome text.\n\n* * *\n\n> Said once.\n\n    SELECT 1 < 2;\n",
    );
  });

  it("groups list items into lists, with their nested items", () => {
    const page = pageOf(
      { id: "b1", type: "bulleted_list", properties: title("Apples"), content: ["b1a"] },
      { id: "b1a", type: "bulleted_list", properties: title("Green ones"), parent: "b1" },
      { id: "b2", type: "bulleted_list", properties: title("Pears") },
      { id: "n1", type: "numbered_list", properties: title("First") },
      { id: "n2", type: "numbered_list", properties: title("Second") },
      { id: "t1", type: "to_do", properties: { title: [["Done this"]], checked: [["Yes"]] } },
      { id: "t2", type: "to_do", properties: title("Not yet") },
    );
    expect(page.html).toContain("<ul><li>Apples<ul><li>Green ones</li></ul></li><li>Pears</li></ul>");
    expect(page.html).toContain("<ol><li>First</li><li>Second</li></ol>");
    expect(page.html).toContain("<ul><li>☑ Done this</li><li>☐ Not yet</li></ul>");
  });

  it("makes callouts, toggles with their contents, and column layouts", () => {
    const page = pageOf(
      { id: "co", type: "callout", properties: title("Heads up."), content: ["co1"], format: { page_icon: "📅" } },
      { id: "co1", type: "text", properties: title("Inside the callout."), parent: "co" },
      { id: "tg", type: "toggle", properties: title("What changed"), content: ["tg1"] },
      { id: "tg1", type: "text", properties: title("Inside the toggle."), parent: "tg" },
      {
        id: "th",
        type: "sub_header",
        properties: title("Folded heading"),
        format: { toggleable: true },
        content: ["th1"],
      },
      { id: "th1", type: "text", properties: title("Under the folded heading."), parent: "th" },
      { id: "cl", type: "column_list", content: ["c1", "c2"] },
      { id: "c1", type: "column", content: ["c1t"], parent: "cl" },
      { id: "c1t", type: "text", properties: title("Left column."), parent: "c1" },
      { id: "c2", type: "column", content: ["c2t"], parent: "cl" },
      { id: "c2t", type: "text", properties: title("Right column."), parent: "c2" },
    );
    expect(page.html).toContain("<blockquote><p>Heads up.</p><p>Inside the callout.</p></blockquote>");
    expect(page.html).toContain("<details open><summary>What changed</summary><p>Inside the toggle.</p></details>");
    expect(page.html).toContain("<h3>Folded heading</h3><p>Under the folded heading.</p>");
    expect(page.html).toContain("<div><div><p>Left column.</p></div><div><p>Right column.</p></div></div>");
  });

  it("makes tables in the column order, the first row a header when it is one", () => {
    const page = pageOf(
      {
        id: "tb",
        type: "table",
        content: ["r1", "r2"],
        format: { table_block_column_order: ["y", "x"], table_block_column_header: true },
      },
      { id: "r1", type: "table_row", properties: { x: [["Weight"]], y: [["Section"]] }, parent: "tb" },
      { id: "r2", type: "table_row", properties: { x: [["10%"]], y: [["One"]] }, parent: "tb" },
    );
    expect(page.html).toContain(
      "<table><tr><th>Section</th><th>Weight</th></tr><tr><td>One</td><td>10%</td></tr></table>",
    );
  });

  it("makes equations and bookmarks", () => {
    const page = pageOf(
      { id: "eq", type: "equation", properties: title("E = mc^2") },
      {
        id: "bm",
        type: "bookmark",
        properties: { link: [["https://example.com/guide"]], title: [["The guide"]] },
      },
      { id: "bm2", type: "bookmark", properties: { link: [["https://example.com/bare"]] } },
    );
    expect(page.html).toContain("<p>$$E = mc^2$$</p>");
    expect(page.html).toContain('<p><a href="https://example.com/guide">The guide</a></p>');
    expect(page.html).toContain('<p><a href="https://example.com/bare">https://example.com/bare</a></p>');
    expect(page.links).toEqual([]);
  });

  it("marks text bold, italic, struck through, as code, as links and as inline equations, escaping it", () => {
    const page = pageOf({
      id: "t",
      type: "text",
      properties: {
        title: [
          ["Bold", [["b"]]],
          [" and "],
          ["both", [["b"], ["i"]]],
          [", "],
          ["gone", [["s"]]],
          [", "],
          ["x < y", [["c"]]],
          [", "],
          ["a link", [["a", "https://example.com/?a=1&b=2"]]],
          [", "],
          ["⁍", [["e", "a^2"]]],
          [" & <done>"],
        ],
      },
    });
    expect(page.html).toContain(
      "<p><strong>Bold</strong> and <em><strong>both</strong></em>, <s>gone</s>, <code>x &lt; y</code>, " +
        '<a href="https://example.com/?a=1&amp;b=2">a link</a>, $a^2$ &amp; &lt;done&gt;</p>',
    );
  });

  describe("sub-pages", () => {
    const subId = "22222222222222222222222222222222";
    const otherId = "33333333-3333-3333-3333-333333333333";

    it("are links to https://<site>/<id>, and the page's links", () => {
      const page = pageOf(
        { id: "22222222-2222-2222-2222-222222222222", type: "page", properties: title("Section 1"), content: ["x"] },
        { id: otherId, type: "page", properties: title("Section 2") },
      );
      expect(page.html).toContain(`<p><a href="${site}/${subId}">Section 1</a></p>`);
      expect(page.links).toEqual([`${site}/${subId}`, `${site}/33333333333333333333333333333333`]);
      expect(textOf(page.html)).toContain(`[Section 1](${site}/${subId})`);
    });

    it("include links to pages on the same site, Notion links, mentions and links to a page, once each", () => {
      const page = pageOf(
        {
          id: "t",
          type: "text",
          properties: {
            title: [
              ["See ", []],
              ["here", [["a", `/Section-1-${subId}?pvs=21`]]],
              [", "],
              ["there", [["a", `https://www.notion.so/team/${otherId.replaceAll("-", "")}#abc`]]],
              [", "],
              ["‣", [["p", "44444444-4444-4444-4444-444444444444", "s"]]],
              [", "],
              ["again", [["a", `${site}/Section-1-${subId}`]]],
              [", "],
              ["elsewhere", [["a", "https://other.notion.site/Other-55555555555555555555555555555555"]]],
            ],
          },
        },
        {
          id: "al",
          type: "alias",
          format: { alias_pointer: { id: "66666666-6666-6666-6666-666666666666", table: "block" } },
        },
        { id: "44444444-4444-4444-4444-444444444444", type: "page", properties: title("Mentioned"), parent: "x" },
        { id: "66666666-6666-6666-6666-666666666666", type: "page", properties: title("Linked to"), parent: "x" },
      );
      expect(page.html).toContain(`<a href="${site}/${subId}">here</a>`);
      expect(page.html).toContain(`<a href="${site}/${otherId.replaceAll("-", "")}">there</a>`);
      expect(page.html).toContain(`<a href="${site}/44444444444444444444444444444444">Mentioned</a>`);
      expect(page.html).toContain(`<p><a href="${site}/66666666666666666666666666666666">Linked to</a></p>`);
      expect(page.html).toContain(
        '<a href="https://other.notion.site/Other-55555555555555555555555555555555">elsewhere</a>',
      );
      expect(page.links).toEqual([
        `${site}/${subId}`,
        `${site}/${otherId.replaceAll("-", "")}`,
        `${site}/44444444444444444444444444444444`,
        `${site}/66666666666666666666666666666666`,
      ]);
    });
  });

  it("keeps an unknown block type's plain text, and nothing of one without text", () => {
    const page = pageOf(
      { id: "u1", type: "some_new_block", properties: { title: [["Still ", [["b"]]], ["readable."]] } },
      { id: "u2", type: "image", format: { display_source: "https://example.com/x.png" } },
    );
    expect(page.html).toContain("<p>Still readable.</p>");
    expect(page.html).not.toContain("example.com/x.png");
  });

  it("follows synced blocks to their original", () => {
    const page = pageOf(
      {
        id: "ref",
        type: "transclusion_reference",
        format: { transclusion_reference_pointer: { id: "orig", table: "block" } },
      },
      { id: "orig", type: "transclusion_container", content: ["o1"], parent: "x" },
      { id: "o1", type: "text", properties: title("Synced text."), parent: "orig" },
    );
    expect(page.html).toContain("<p>Synced text.</p>");
  });

  it("reads records wrapped once, as before February 2026, too", () => {
    const all = {
      [pageId]: { value: { id: pageId, type: "page", properties: title("Old"), content: ["t"] }, role: "reader" },
      t: { value: { id: "t", type: "text", properties: title("Old shape.") }, role: "reader" },
    };
    expect(notionPageOf(all, pageId, site)?.html).toContain("<p>Old shape.</p>");
  });

  it("makes no page when the page's record is missing or isn't a page (its format changed)", () => {
    expect(notionPageOf({}, pageId, site)).toBeNull();
    expect(notionPageOf(records({ id: pageId, type: "text", properties: title("x") }), pageId, site)).toBeNull();
    expect(notionPageOf({ [pageId]: { something: "else" } }, pageId, site)).toBeNull();
  });

  it("lists the blocks the page holds that aren't loaded yet, not those of its sub-pages", () => {
    const all = records(
      { id: pageId, type: "page", properties: title("Guide"), content: ["tg", "sub", "gone"] },
      { id: "tg", type: "toggle", properties: title("Toggle"), content: ["tg1", "tg2"] },
      { id: "tg1", type: "text", properties: title("Loaded") },
      { id: "sub", type: "page", properties: title("Sub-page"), content: ["s1"] },
      { id: "al", type: "alias", format: { alias_pointer: { id: "target" } } },
    );
    expect(missingBlockIds(all, pageId)).toEqual(["tg2", "gone"]);
  });
});

describe("a Notion page's id", () => {
  it("is the address's trailing 32 hex characters, as a dashed id", () => {
    expect(notionPageIdOf(`${site}/Databricks-Certified-31741e81b4cb80a4800ac260d09bad64`)).toBe(
      "31741e81-b4cb-80a4-800a-c260d09bad64",
    );
    expect(notionPageIdOf(`${site}/31741E81B4CB80A4800AC260D09BAD64?pvs=4#part`)).toBe(
      "31741e81-b4cb-80a4-800a-c260d09bad64",
    );
    expect(notionPageIdOf(`${site}/`)).toBeNull();
    expect(notionPageIdOf(`${site}/Page-31741e81b4cb80a4800ac260d09bad6`)).toBeNull();
    expect(notionPageIdOf("not an address")).toBeNull();
  });
});

describe("the spec's Notion page, from saved page data", () => {
  const fixture = (name: string) =>
    JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", name), "utf8")).recordMap.block as NotionRecords;
  const id = "31741e81-b4cb-80a4-800a-c260d09bad64";
  const notionSite = "https://hilarious-bath-01d.notion.site";

  it("is read whole, its toggle's table included, with its 8 sub-pages as links", () => {
    const chunk = fixture("notion-load-page-chunk.json");
    expect(missingBlockIds(chunk, id)).toHaveLength(5);
    const withToggle = { ...chunk, ...fixture("notion-sync-record-values-1.json") };
    expect(missingBlockIds(withToggle, id)).toHaveLength(8);
    const all = { ...withToggle, ...fixture("notion-sync-record-values-2.json") };
    expect(missingBlockIds(all, id)).toEqual([]);

    const page = notionPageOf(all, id, notionSite)!;
    const read = readHtmlPage(new TextEncoder().encode(page.html));
    expect(read.title).toBe("Databricks Certified Data Engineer Associate");
    expect(read.text).toContain("Prerequisites");
    expect(read.text).toContain("What changed from the November 2025 curriculum");
    expect(read.words).toBeGreaterThan(500);
    expect(page.links).toHaveLength(8);
    expect(page.links.every((link) => link.startsWith(`${notionSite}/`))).toBe(true);
  });
});
