import { describe, expect, it } from "vitest";
import { createCrawler } from "./crawler";
import { createBrowserPageRenderer } from "./pageRenderer";
import { createNodeWebFetcher } from "./webFetcher";

// Fetches from the real internet: a small public page, and this computer refused through real name resolution.
const fetcher = createNodeWebFetcher();

describe("Node WebFetcher (live)", () => {
  it("gets a public page", async () => {
    const result = await fetcher.get("https://example.com/");
    expect(result).toMatchObject({ finalUrl: "https://example.com/", status: 200 });
    expect("contentType" in result && result.contentType).toMatch(/^text\/html/);
  });

  it("refuses localhost after resolving it", async () => {
    expect(await fetcher.get("http://localhost:4317/")).toEqual({ problem: { kind: "thisComputer" } });
  });

  it("crawls a small public site", async () => {
    const result = await createCrawler({ fetcher, renderer: createBrowserPageRenderer() }).crawl(
      "https://example.com/",
      { maxPages: 2 },
    );
    expect(result.end).not.toBe("refused");
    expect(result.items[0]).toMatchObject({ kind: "fetched", type: "html" });
  });
});
