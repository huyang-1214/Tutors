// The NotionPages seam: reads one page of a public Notion site (`*.notion.site`) from the page data Notion's public
// pages load (ADR 0009), instead of rendering it in the browser: the unofficial `loadPageChunk` (the page and its first
// blocks), then `syncRecordValuesMain` for the blocks still missing (toggles' contents, say), in batches, round after
// round, at most `maxBlocks` blocks; the request shapes and host are those `notion-client` 8.0.8 uses. Its blocks become
// the page's HTML (notionBlocks.ts) and its sub-pages its links. Every request goes through the WebFetcher, so by its
// address rules and with our User-Agent. `unsupported`: the address isn't a Notion site's page, or Notion's answer
// isn't in the format known; the Crawler then renders the page in the browser. The real adapter is below; tests use a
// table of addresses → results (fakeNotionPages.ts), or this one on the fake site.
import type { WebProblem } from "../../shared/schemas";
import { blockOf, missingBlockIds, notionPageIdOf, notionPageOf, type NotionRecords } from "./notionBlocks";
import type { WebFetcher } from "./webFetcher";

// A page read: `finalUrl` is its address (without a fragment), `html` the page made from its blocks, `title` its
// title, `links` the Notion pages on its site it holds or links to.
export type NotionRead = { finalUrl: string; html: string; title: string; links: string[] };

// A problem's `retryAfter` is Notion's Retry-After header, if it answered with one (after a 429).
export type NotionReadResult = NotionRead | { problem: WebProblem; retryAfter?: string } | { unsupported: true };

export interface NotionPages {
  // Aborting the signal makes `read` reject with its reason.
  read(address: string, options?: { signal?: AbortSignal }): Promise<NotionReadResult>;
}

// Where Notion's page data is asked for: Notion's own host for its apps (www.notion.so until August 2026).
export const notionApi = "https://app.notion.com/api/v3";

// `maxBlocks`: the most blocks loaded for one page, so a huge page can't run away; `batchSize`: the most blocks asked
// for in one request.
export type NotionLimits = { maxBlocks: number; batchSize: number };

export const defaultNotionLimits: NotionLimits = { maxBlocks: 2000, batchSize: 100 };

// Whether an address is on a public Notion site.
export function isNotionSite(address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === "https:" && url.hostname.toLowerCase().endsWith(".notion.site");
  } catch {
    return false;
  }
}

export function createNotionPages(fetcher: WebFetcher, limits: NotionLimits = defaultNotionLimits): NotionPages {
  // Notion's answer to a post: its JSON, or the problem (an error status included), or null when it isn't JSON.
  const ask = async (
    endpoint: string,
    body: unknown,
    signal: AbortSignal | undefined,
  ): Promise<{ json: unknown } | { problem: WebProblem; retryAfter?: string } | null> => {
    const result = await fetcher.post(
      `${notionApi}/${endpoint}`,
      { contentType: "application/json", text: JSON.stringify(body) },
      signal === undefined ? {} : { signal },
    );
    if ("problem" in result) return result;
    if (result.status !== 200) {
      const problem: WebProblem = { kind: "status", status: result.status };
      return result.retryAfter === undefined ? { problem } : { problem, retryAfter: result.retryAfter };
    }
    try {
      return { json: JSON.parse(new TextDecoder().decode(result.bytes)) };
    } catch {
      return null;
    }
  };

  return {
    async read(address, { signal } = {}) {
      const pageId = isNotionSite(address) ? notionPageIdOf(address) : null;
      if (pageId === null) return { unsupported: true };
      const page = new URL(address);
      page.hash = "";

      const chunk = await ask(
        "loadPageChunk",
        { pageId, limit: 100, chunkNumber: 0, cursor: { stack: [] }, verticalColumns: false },
        signal,
      );
      if (chunk === null) return { unsupported: true };
      if ("problem" in chunk) return chunk;
      const first = blocksIn(chunk.json);
      // The chunk always holds the page itself.
      if (first === null || blockOf(first[pageId]) === null) return { unsupported: true };
      const records: NotionRecords = { ...first };

      // Blocks asked for already, so one Notion doesn't give is never asked for again.
      const asked = new Set<string>();
      for (;;) {
        const room = limits.maxBlocks - Object.keys(records).length;
        const missing = missingBlockIds(records, pageId)
          .filter((id) => !asked.has(id))
          .slice(0, Math.max(0, room));
        if (missing.length === 0) break;
        for (let start = 0; start < missing.length; start += limits.batchSize) {
          const batch = missing.slice(start, start + limits.batchSize);
          for (const id of batch) asked.add(id);
          const answer = await ask(
            "syncRecordValuesMain",
            { requests: batch.map((id) => ({ table: "block", id, version: -1 })) },
            signal,
          );
          if (answer === null) return { unsupported: true };
          if ("problem" in answer) return answer;
          const blocks = blocksIn(answer.json);
          if (blocks === null) return { unsupported: true };
          Object.assign(records, blocks);
        }
      }

      const read = notionPageOf(records, pageId, page.origin);
      if (read === null) return { unsupported: true };
      return { finalUrl: page.href, ...read };
    },
  };
}

// The block records in Notion's answer (`{ recordMap: { block } }`); null when it has none.
function blocksIn(json: unknown): NotionRecords | null {
  if (typeof json !== "object" || json === null) return null;
  const recordMap = (json as { recordMap?: unknown }).recordMap;
  if (typeof recordMap !== "object" || recordMap === null) return null;
  const block = (recordMap as { block?: unknown }).block;
  return typeof block === "object" && block !== null ? (block as NotionRecords) : null;
}
