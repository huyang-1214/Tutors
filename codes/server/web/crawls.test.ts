import { describe, expect, it } from "vitest";
import { CrawlNotFoundError } from "../errors";
import type { Crawler } from "./crawler";
import { createCrawls } from "./crawls";
import type { FetchedPagesStore } from "./fetchedPages";

const minute = 60_000;

// Crawls whose Crawler finds nothing at once, except for links containing "slow", which run until cancelled; and a
// clock the test moves.
function crawlsAt() {
  const clock = { now: 0 };
  const crawler: Crawler = {
    crawl: (link, { signal } = {}) =>
      link.includes("slow")
        ? new Promise((resolve) =>
            signal?.addEventListener("abort", () => resolve({ end: "cancelled", items: [], noBrowser: false })),
          )
        : Promise.resolve({ end: "done", items: [], noBrowser: false }),
  };
  const fetchedPages: FetchedPagesStore = {
    has: async () => false,
    read: async () => null,
    store: async () => {},
    latest: async () => null,
    remember: async () => {},
  };
  const crawls = createCrawls({ crawler, fetchedPages, language: () => "en", now: () => clock.now });
  // Starts a crawl and answers once it has ended.
  const crawlToEnd = async (url: string): Promise<string> => {
    const { id } = crawls.start({ url, maxPages: 50, reach: "under" });
    await new Promise<void>((resolve) =>
      crawls.subscribe(id, (view) => {
        if (view.state !== "running") resolve();
      }),
    );
    return id;
  };
  return { clock, crawls, crawlToEnd };
}

describe("Crawls", () => {
  it("forget a crawl 30 minutes after it ended, as if it were unknown", async () => {
    const { clock, crawls, crawlToEnd } = crawlsAt();
    const id = await crawlToEnd("https://x.com/guide/");

    clock.now = 30 * minute;
    expect(crawls.view(id)).toMatchObject({ state: "done" });
    expect(crawls.has(id)).toBe(true);
    clock.now = 30 * minute + 1;
    expect(crawls.has(id)).toBe(false);
    expect(() => crawls.view(id)).toThrow(CrawlNotFoundError);
    await expect(crawls.cancel(id)).rejects.toThrow(CrawlNotFoundError);
  });

  it("keep at most the 20 most recently ended crawls", async () => {
    const { clock, crawls, crawlToEnd } = crawlsAt();
    const ids: string[] = [];
    for (let index = 0; index < 21; index++) {
      clock.now = index;
      ids.push(await crawlToEnd(`https://x.com/guide/${index}/`));
    }

    expect(() => crawls.view(ids[0]!)).toThrow(CrawlNotFoundError);
    for (const id of ids.slice(1)) expect(crawls.view(id)).toMatchObject({ state: "done" });
  });

  it("never forget a crawl still running", async () => {
    const { clock, crawls, crawlToEnd } = crawlsAt();
    const { id } = crawls.start({ url: "https://x.com/slow/", maxPages: 50, reach: "under" });
    for (let index = 0; index < 21; index++) await crawlToEnd(`https://x.com/guide/${index}/`);
    clock.now = 60 * minute;

    expect(crawls.view(id)).toMatchObject({ state: "running" });
    expect(await crawls.cancel(id)).toMatchObject({ state: "cancelled" });
  });
});
