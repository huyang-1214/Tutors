import { describe, expect, it } from "vitest";
import { readHtmlPage } from "../ingest/converters";
import { createNotionPages, type NotionRead } from "./notionPages";
import { createNodeWebFetcher, type WebFetcher } from "./webFetcher";

// Reads a public Notion page from Notion's real page data (ADR 0009), gently: one page, three requests (the chunk, its
// toggle's blocks, then the rows of the table inside the toggle). Notion rate-limits (HTTP 429, then about a minute's
// cooldown): run sparingly.
const notionPage =
  "https://hilarious-bath-01d.notion.site/Databricks-Certified-Data-Engineer-Associate-31741e81b4cb80a4800ac260d09bad64";

describe("NotionPages (live)", () => {
  it("reads a whole Notion page, its toggle's contents and its sub-pages, in a few small requests", async () => {
    const node = createNodeWebFetcher();
    const asked: string[] = [];
    const fetcher: WebFetcher = {
      get: (address, options) => node.get(address, options),
      post: (address, body, options) => {
        asked.push(address);
        return node.post(address, body, options);
      },
    };
    const started = Date.now();
    const result = await createNotionPages(fetcher).read(notionPage);
    const seconds = (Date.now() - started) / 1000;
    expect(result).toMatchObject({ finalUrl: notionPage, title: "Databricks Certified Data Engineer Associate" });
    const { html, links } = result as NotionRead;
    const page = readHtmlPage(new TextEncoder().encode(html));
    const prerequisites = page.text.includes("Prerequisites");
    console.log(
      `"${page.title}": ${page.words} words, "Prerequisites" ${prerequisites ? "present" : "missing"}, ` +
        `${links.length} sub-page links, ${asked.length} requests, in ${seconds} s`,
    );
    expect(prerequisites).toBe(true);
    expect(page.text).toContain("What changed from the November 2025 curriculum");
    expect(page.words).toBeGreaterThan(500);
    expect(links.length).toBeGreaterThanOrEqual(7);
    expect(links.every((link) => link.startsWith("https://hilarious-bath-01d.notion.site/"))).toBe(true);
    expect(asked.length).toBeLessThanOrEqual(3);
  });
});
