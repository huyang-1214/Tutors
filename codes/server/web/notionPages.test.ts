import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readHtmlPage } from "../ingest/converters";
import { userAgent } from "./addressRules";
import { createFakeSiteFetcher, type FakeAsked, type FakePage } from "./fakeSiteFetcher";
import { createNotionPages, notionApi, type NotionRead } from "./notionPages";

const specPage =
  "https://hilarious-bath-01d.notion.site/Databricks-Certified-Data-Engineer-Associate-31741e81b4cb80a4800ac260d09bad64";
const specPageId = "31741e81-b4cb-80a4-800a-c260d09bad64";
const loadPageChunk = `${notionApi}/loadPageChunk`;
const syncRecordValues = `${notionApi}/syncRecordValuesMain`;

const fixture = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", name), "utf8"));
const json = (value: unknown): FakePage => ({ contentType: "application/json", body: JSON.stringify(value) });

// Notion's page data for the spec's page, as saved: the chunk, and every block record any of the three responses held,
// which syncRecordValues answers by id (an id it doesn't have is left out, as Notion leaves out what it can't give).
const chunk = fixture("notion-load-page-chunk.json");
const allRecords: Record<string, unknown> = {
  ...chunk.recordMap.block,
  ...fixture("notion-sync-record-values-1.json").recordMap.block,
  ...fixture("notion-sync-record-values-2.json").recordMap.block,
};
const asked = (request: FakeAsked) => JSON.parse(request.body ?? "{}");
const notionSite = () =>
  createFakeSiteFetcher({
    pages: {
      [loadPageChunk]: { answer: (request) => (asked(request).pageId === specPageId ? json(chunk) : { status: 400 }) },
      [syncRecordValues]: {
        answer: (request) => {
          const ids: string[] = asked(request).requests.map(({ id }: { id: string }) => id);
          const block = Object.fromEntries(ids.flatMap((id) => (id in allRecords ? [[id, allRecords[id]]] : [])));
          return json({ recordMap: { __version__: 3, block } });
        },
      },
    },
  });

describe("NotionPages", () => {
  it("reads a public Notion page from its page data: the chunk, then the missing blocks", async () => {
    const fetcher = notionSite();
    const result = await createNotionPages(fetcher).read(specPage);
    expect(result).toMatchObject({ finalUrl: specPage, title: "Databricks Certified Data Engineer Associate" });
    const { html, links } = result as NotionRead;
    const page = readHtmlPage(new TextEncoder().encode(html));
    expect(page.text).toContain("Prerequisites");
    expect(page.words).toBeGreaterThan(500);
    expect(links).toHaveLength(8);

    expect(fetcher.requests.map(({ url, method }) => `${method} ${url}`)).toEqual([
      `POST ${loadPageChunk}`,
      `POST ${syncRecordValues}`,
      `POST ${syncRecordValues}`,
    ]);
    expect(fetcher.requests.every((request) => request.userAgent === userAgent)).toBe(true);
    expect(fetcher.requests.every((request) => request.contentType === "application/json")).toBe(true);
    expect(asked(fetcher.requests[0]!)).toEqual({
      pageId: specPageId,
      limit: 100,
      chunkNumber: 0,
      cursor: { stack: [] },
      verticalColumns: false,
    });
    expect(asked(fetcher.requests[1]!).requests).toHaveLength(5);
    expect(asked(fetcher.requests[1]!).requests[0]).toEqual({
      table: "block",
      id: "d0bc78cf-662a-4c1e-805d-2196b7b148de",
      version: -1,
    });
  });

  it("asks for the missing blocks in batches, and never twice for a block Notion didn't give", async () => {
    const fetcher = notionSite();
    const blocks = { ...chunk.recordMap.block };
    const root = blocks[specPageId].value.value;
    blocks[specPageId] = { ...blocks[specPageId], value: { ...blocks[specPageId].value, value: { ...root } } };
    blocks[specPageId].value.value.content = [...root.content, "99999999-9999-9999-9999-999999999999"];
    fetcher.site.pages[loadPageChunk] = json({ recordMap: { block: blocks } });
    await createNotionPages(fetcher, { maxBlocks: 1000, batchSize: 2 }).read(specPage);
    // 6 missing at first (the toggle's 5 and one Notion never gives): 3 batches; then the table's 8 rows: 4.
    expect(fetcher.requests.map((request) => asked(request).requests?.length ?? "chunk")).toEqual([
      "chunk",
      ...[2, 2, 2],
      ...[2, 2, 2, 2],
    ]);
  });

  it("stops loading blocks at the cap, giving the page as loaded", async () => {
    const fetcher = notionSite();
    const result = await createNotionPages(fetcher, { maxBlocks: 50, batchSize: 100 }).read(specPage);
    expect(fetcher.requests).toHaveLength(1);
    expect((result as NotionRead).html).toContain("Prerequisites");
    expect((result as NotionRead).html).not.toContain("This version of the exam went live");
  });

  it("gives an error status as the problem, with its Retry-After", async () => {
    const fetcher = notionSite();
    fetcher.site.pages[loadPageChunk] = { status: 429, headers: { "retry-after": "60" } };
    expect(await createNotionPages(fetcher).read(specPage)).toEqual({
      problem: { kind: "status", status: 429 },
      retryAfter: "60",
    });
    fetcher.site.pages[loadPageChunk] = { status: 400, contentType: "application/json", body: "{}" };
    expect(await createNotionPages(fetcher).read(specPage)).toEqual({ problem: { kind: "status", status: 400 } });
    fetcher.site.pages[loadPageChunk] = { unreachable: true };
    expect(await createNotionPages(fetcher).read(specPage)).toEqual({ problem: { kind: "unreachable" } });
  });

  it("gives a missing block batch's problem too", async () => {
    const fetcher = notionSite();
    fetcher.site.pages[syncRecordValues] = { status: 429 };
    expect(await createNotionPages(fetcher).read(specPage)).toEqual({ problem: { kind: "status", status: 429 } });
  });

  it("is unsupported for an address that isn't a Notion site's page, asking nothing", async () => {
    const fetcher = notionSite();
    const pages = createNotionPages(fetcher);
    expect(await pages.read("https://hilarious-bath-01d.notion.site/")).toEqual({ unsupported: true });
    expect(await pages.read("https://example.com/Page-31741e81b4cb80a4800ac260d09bad64")).toEqual({
      unsupported: true,
    });
    expect(fetcher.requests).toEqual([]);
  });

  it("is unsupported when Notion's answer isn't in the format known (its format changed)", async () => {
    const fetcher = notionSite();
    const pages = createNotionPages(fetcher);
    for (const answer of [
      { contentType: "text/html", body: "<html>Moved</html>" },
      json({ somethingElse: true }),
      json({ recordMap: { block: {} } }),
      json({ recordMap: { block: { [specPageId]: { value: { value: { id: specPageId, type: "text" } } } } } }),
    ]) {
      fetcher.site.pages[loadPageChunk] = answer;
      expect(await pages.read(specPage)).toEqual({ unsupported: true });
    }
  });
});
