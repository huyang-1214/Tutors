// The fake Notion page data: NotionPages for tests, over a table of addresses → pages read (or a problem, or
// `unsupported`) in place of Notion's API (as fakePageRenderer.ts stands in for the browser).
import type { WebProblem } from "../../shared/schemas";
import type { NotionPages, NotionReadResult } from "./notionPages";

// A page as read from Notion's page data: its HTML, its title (by default the HTML's `<title>`) and its links (by
// default none); or the problem reading it ends with (and the Retry-After answered with it); or `unsupported` (Notion's
// format changed).
export type FakeNotionPage =
  | { html: string; title?: string; links?: string[] }
  | { problem: WebProblem; retryAfter?: string }
  | { unsupported: true };

export type FakeNotionPages = NotionPages & {
  // Pages by full address; an address not listed is unsupported. Changeable during a test.
  pages: Record<string, FakeNotionPage>;
  // The addresses read, in order.
  reads: string[];
};

export function createFakeNotionPages(pages: Record<string, FakeNotionPage> = {}): FakeNotionPages {
  const notion: FakeNotionPages = {
    pages,
    reads: [],
    async read(address, { signal } = {}): Promise<NotionReadResult> {
      signal?.throwIfAborted();
      notion.reads.push(address);
      const page = notion.pages[address] ?? { unsupported: true };
      if (!("html" in page)) return page;
      return {
        finalUrl: address,
        html: page.html,
        title: page.title ?? /<title>([^<]*)<\/title>/i.exec(page.html)?.[1] ?? "",
        links: page.links ?? [],
      };
    },
  };
  return notion;
}
