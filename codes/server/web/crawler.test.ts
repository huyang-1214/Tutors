import { describe, expect, it } from "vitest";
import type { FetchedAddress } from "../../shared/schemas";
import {
  createCrawler,
  type CrawlItem,
  type CrawlOptions,
  type CrawlPages,
  type CrawlProgress,
  type FetchedOriginal,
} from "./crawler";
import { createFakeNotionPages } from "./fakeNotionPages";
import { createFakePageRenderer } from "./fakePageRenderer";
import { createFakeSiteFetcher, type FakePage, type FakeSite } from "./fakeSiteFetcher";
import { renderedPageId } from "./reading";
import type { WebFetchLimits } from "./webFetcher";

const html = (body: string): FakePage => ({ contentType: "text/html; charset=utf-8", body: `<html>${body}</html>` });
const robots = (rules: string): FakePage => ({ contentType: "text/plain", body: rules });

// A crawler on the fake site, keeping what it fetches in memory as the crawl API keeps it in the fetched-pages store:
// each original by content hash, and what each address held last with its validators.
function crawlOf(site: FakeSite, limits?: WebFetchLimits, pauseMs = 0) {
  const fetcher = createFakeSiteFetcher(site, limits);
  // What the crawl kept, by content hash, and how many requests had been made when each was kept.
  const kept = new Map<string, { original: FetchedOriginal; bytes: Uint8Array; requestsSoFar: number }>();
  const addressIndex = new Map<string, FetchedAddress>();
  const pages: CrawlPages = {
    latest: async (address) => addressIndex.get(address) ?? null,
    read: async (sha256) => {
      const entry = kept.get(sha256);
      if (entry === undefined) return null;
      const { sha256: _sha256, validators: _validators, ...page } = entry.original;
      return { page: { sha256, ...page, title: null, fetchedAt: "2026-10-26T00:00:00.000Z" }, bytes: entry.bytes };
    },
  };
  const keep = async (original: FetchedOriginal, bytes: Uint8Array): Promise<void> => {
    kept.set(original.sha256, { original, bytes, requestsSoFar: fetcher.requests.length });
    addressIndex.set(original.address, { address: original.address, sha256: original.sha256, ...original.validators });
  };
  // No browser: a page with nothing readable is kept as fetched.
  const renderer = createFakePageRenderer();
  renderer.unavailable = true;
  const crawler = createCrawler({ fetcher, renderer, pages, pauseMs });
  return {
    fetcher,
    kept,
    crawl: (link: string, options?: CrawlOptions) => crawler.crawl(link, { keep, ...options }),
    requested: () => fetcher.requests.map((request) => request.url),
  };
}

const addresses = (items: CrawlItem[]): string[] => items.map((item) => item.address);

describe("Crawler", () => {
  describe("scope", () => {
    const site: FakeSite = {
      pages: {
        "https://x.com/robots.txt": robots(""),
        "https://x.com/guide/intro.html": html(
          `<a href="a.html">A</a> <a href="b/c.html#part">C</a> <a href="../other.html">Other</a>
           <a href="https://other.com/guide/x.html">Other site</a> <a href="http://x.com/guide/a.html">http</a>
           <a href="https://x.com:8443/guide/a.html">port</a> <a href="/guide/a.html#top">A again</a>
           <a href="/guidebook/">Guidebook</a> <a href="a.html?page=2">A page 2</a>`,
        ),
        "https://x.com/guide/a.html": html(`<a href="deep/d.html">D</a> <a href="intro.html">Back</a>`),
        "https://x.com/guide/b/c.html": html(`<a href="../intro.html#top">Back</a>`),
        "https://x.com/guide/a.html?page=2": html(`page 2`),
        "https://x.com/guide/deep/d.html": html(`deep`),
      },
    };

    it("walks breadth-first from the link through the pages under its path on the same site", async () => {
      const { crawl, requested, kept } = crawlOf(site);
      const result = await crawl("https://x.com/guide/intro.html#start");
      expect(result.end).toBe("done");
      expect(addresses(result.items)).toEqual([
        "https://x.com/guide/intro.html",
        "https://x.com/guide/a.html",
        "https://x.com/guide/b/c.html",
        "https://x.com/guide/a.html?page=2",
        "https://x.com/guide/deep/d.html",
      ]);
      expect(requested()).toEqual(["https://x.com/robots.txt", ...addresses(result.items)]);
      expect(result.items[0]).toMatchObject({
        kind: "fetched",
        finalAddress: "https://x.com/guide/intro.html",
        type: "html",
        contentType: "text/html; charset=utf-8",
      });
      const last = result.items.at(-1);
      expect(last?.kind === "fetched" && new TextDecoder().decode(kept.get(last.sha256)?.bytes)).toBe(
        "<html>deep</html>",
      );
    });

    it("takes a link without a trailing slash and with no extension as a folder", async () => {
      const { crawl } = crawlOf({
        pages: {
          "https://x.com/docs": html(
            `<a href="docs/a.html">A</a> <a href="/other.html">Other</a> <a href="/docsearch">Search</a>`,
          ),
          "https://x.com/docs/a.html": html(`<a href="/docs">Back</a>`),
          "https://x.com/other.html": html(`other`),
          "https://x.com/docsearch": html(`search`),
        },
      });
      expect(addresses((await crawl("https://x.com/docs")).items)).toEqual([
        "https://x.com/docs",
        "https://x.com/docs/a.html",
      ]);
    });

    it("follows links in a page's declared charset", async () => {
      // `<a href="中文.html">` in GBK.
      const encode = (text: string) => new TextEncoder().encode(text);
      const body = new Uint8Array([...encode(`<a href="`), 0xd6, 0xd0, 0xce, 0xc4, ...encode(`.html">x</a>`)]);
      const { crawl } = crawlOf({
        pages: {
          "https://x.com/guide/": { contentType: "text/html; charset=gbk", body },
          "https://x.com/guide/%E4%B8%AD%E6%96%87.html": html(`Chinese`),
        },
      });
      expect(addresses((await crawl("https://x.com/guide/")).items)).toEqual([
        "https://x.com/guide/",
        "https://x.com/guide/%E4%B8%AD%E6%96%87.html",
      ]);
    });

    it("covers the whole site for a link to its root", async () => {
      const { crawl } = crawlOf({
        pages: {
          "https://x.com/": html(`<a href="/guide/a.html">A</a> <a href="https://other.com/">Other</a>`),
          "https://x.com/guide/a.html": html(`A`),
        },
      });
      expect(addresses((await crawl("https://x.com")).items)).toEqual(["https://x.com/", "https://x.com/guide/a.html"]);
    });
  });

  describe("linked files", () => {
    const site: FakeSite = {
      pages: {
        "https://x.com/guide/": html(
          `<a href="manual.pdf">PDF</a> <a href="notes.txt">Notes</a> <a href="get?id=3">Download</a>
           <a href="slides.pptx">Slides</a> <a href="photo.png">Photo</a> <a href="all.zip">Zip</a>
           <a href="feed">Feed</a> <a href="readme.md">Readme</a> <a href="page.php">PHP page</a>`,
        ),
        "https://x.com/guide/manual.pdf": { contentType: "application/octet-stream", body: "%PDF-1.4 manual" },
        "https://x.com/guide/notes.txt": { contentType: "text/plain", body: `<a href="hidden.html">not a link</a>` },
        "https://x.com/guide/get?id=3": { contentType: "application/pdf", body: "%PDF-1.4 download" },
        "https://x.com/guide/slides.pptx": {
          contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          body: "PK slides",
        },
        "https://x.com/guide/feed": { contentType: "application/rss+xml", body: "<rss/>" },
        "https://x.com/guide/readme.md": { contentType: "text/plain; charset=utf-8", body: "# Readme" },
        "https://x.com/guide/page.php": html(`php page`),
        "https://x.com/guide/hidden.html": html(`hidden`),
      },
    };

    it("fetches the supported files the pages link to, typed by extension or content type, following links in HTML only", async () => {
      const { crawl, requested } = crawlOf(site);
      const { items } = await crawl("https://x.com/guide/");
      expect(items.map((item) => [item.address, item.kind === "fetched" ? item.type : item.kind])).toEqual([
        ["https://x.com/guide/", "html"],
        ["https://x.com/guide/manual.pdf", "pdf"],
        ["https://x.com/guide/notes.txt", "txt"],
        ["https://x.com/guide/get?id=3", "pdf"],
        ["https://x.com/guide/slides.pptx", "pptx"],
        ["https://x.com/guide/feed", "failed"],
        ["https://x.com/guide/readme.md", "md"],
        ["https://x.com/guide/page.php", "html"],
      ]);
      expect(items[5]).toMatchObject({ problem: { kind: "unsupportedType", contentType: "application/rss+xml" } });
      expect(requested()).not.toContain("https://x.com/guide/photo.png");
      expect(requested()).not.toContain("https://x.com/guide/all.zip");
      expect(requested()).not.toContain("https://x.com/guide/hidden.html");
    });
  });

  describe("robots.txt", () => {
    const pages = {
      "https://x.com/guide/": html(`<a href="a.html">A</a> <a href="private/p.html">P</a> <a href="b.html">B</a>`),
      "https://x.com/guide/a.html": html(`A`),
      "https://x.com/guide/private/p.html": html(`P`),
      "https://x.com/guide/b.html": html(`B`),
    };

    it("is read first, and the pages it disallows aren't fetched", async () => {
      const { crawl, requested } = crawlOf({
        pages: { ...pages, "https://x.com/robots.txt": robots("User-agent: *\nDisallow: /guide/private/\n") },
      });
      const result = await crawl("https://x.com/guide/");
      expect(result.end).toBe("done");
      expect(addresses(result.items)).toEqual([
        "https://x.com/guide/",
        "https://x.com/guide/a.html",
        "https://x.com/guide/b.html",
      ]);
      expect(requested()[0]).toBe("https://x.com/robots.txt");
    });

    it("refuses the crawl when it disallows the link's own path", async () => {
      const { crawl, requested } = crawlOf({
        pages: { ...pages, "https://x.com/robots.txt": robots("User-agent: *\nDisallow: /\n") },
      });
      expect(await crawl("https://x.com/guide/")).toEqual({
        end: "refused",
        refusal: { kind: "robotsDisallowed" },
        items: [],
      });
      expect(requested()).toEqual(["https://x.com/robots.txt"]);
    });

    it("follows the rules for our own User-agent over `*`", async () => {
      const { crawl } = crawlOf({
        pages: {
          ...pages,
          "https://x.com/robots.txt": robots(
            "User-agent: *\nDisallow: /\n\nUser-agent: Learn & Grill\nDisallow: /guide/b\n",
          ),
        },
      });
      expect(addresses((await crawl("https://x.com/guide/")).items)).toEqual([
        "https://x.com/guide/",
        "https://x.com/guide/a.html",
        "https://x.com/guide/private/p.html",
      ]);
    });

    it("allows everything when the site has none", async () => {
      const { crawl } = crawlOf({ pages });
      expect((await crawl("https://x.com/guide/")).items).toHaveLength(4);
    });

    it("refuses the crawl when it can't be read", async () => {
      const unreachable = crawlOf({ pages: { ...pages, "https://x.com/robots.txt": { unreachable: true } } });
      expect(await unreachable.crawl("https://x.com/guide/")).toEqual({
        end: "refused",
        refusal: { kind: "unreachable" },
        items: [],
      });
      const failing = crawlOf({ pages: { ...pages, "https://x.com/robots.txt": { status: 503, body: "busy" } } });
      expect(await failing.crawl("https://x.com/guide/")).toMatchObject({
        end: "refused",
        refusal: { kind: "status", status: 503 },
      });
    });
  });

  describe("refused links", () => {
    it("refuses a link that isn't an http or https address, or is on this computer, fetching nothing", async () => {
      const { crawl, requested } = crawlOf({ pages: {} });
      expect(await crawl("not a link")).toEqual({ end: "refused", refusal: { kind: "invalidLink" }, items: [] });
      expect(await crawl("ftp://x.com/guide/")).toEqual({ end: "refused", refusal: { kind: "notHttp" }, items: [] });
      expect(await crawl("http://localhost:4317/")).toEqual({
        end: "refused",
        refusal: { kind: "thisComputer" },
        items: [],
      });
      expect(requested()).toEqual([]);
    });
  });

  describe("redirects", () => {
    it("keeps a page redirected within the scope under its final address, and ends one redirected out of it with its problem", async () => {
      const { crawl, requested } = crawlOf({
        pages: {
          "https://x.com/guide/": html(
            `<a href="old.html">Old</a> <a href="moved.html">Moved</a> <a href="secret-link.html">S</a> <a href="new.html">New</a>`,
          ),
          "https://x.com/guide/old.html": { status: 301, location: "/guide/new.html" },
          "https://x.com/guide/moved.html": { status: 302, location: "https://x.com/elsewhere/page.html" },
          "https://x.com/guide/secret-link.html": { status: 302, location: "/guide/secret/s.html" },
          "https://x.com/guide/new.html": html(`<a href="old.html">old</a> new`),
          "https://x.com/robots.txt": robots("User-agent: *\nDisallow: /guide/secret/\n"),
        },
      });
      const { items } = await crawl("https://x.com/guide/");
      expect(items).toHaveLength(4);
      expect(items[1]).toMatchObject({
        kind: "fetched",
        address: "https://x.com/guide/old.html",
        finalAddress: "https://x.com/guide/new.html",
      });
      expect(items[2]).toMatchObject({
        kind: "failed",
        address: "https://x.com/guide/moved.html",
        problem: { kind: "movedOutsideReach", to: "https://x.com/elsewhere/page.html" },
      });
      expect(items[3]).toMatchObject({
        kind: "failed",
        address: "https://x.com/guide/secret-link.html",
        problem: { kind: "robotsDisallowed" },
      });
      // new.html was reached through old.html's redirect, so its own link isn't fetched again.
      expect(requested()).not.toContain("https://x.com/elsewhere/page.html");
      expect(requested()).not.toContain("https://x.com/guide/secret/s.html");
      expect(requested().filter((address) => address === "https://x.com/guide/new.html")).toHaveLength(1);
    });

    it("ends the link itself with its problem when it redirects out of its path", async () => {
      const { crawl } = crawlOf({
        pages: { "http://x.com/guide/": { status: 301, location: "https://x.com/guide/" } },
      });
      expect(await crawl("http://x.com/guide/")).toMatchObject({
        end: "done",
        items: [{ kind: "failed", problem: { kind: "movedOutsideReach", to: "https://x.com/guide/" } }],
      });
    });
  });

  describe("the limit", () => {
    // A guide of `count` pages, the first linking to all the others.
    const guide = (count: number): FakeSite => ({
      pages: {
        "https://x.com/guide/": html(
          Array.from({ length: count - 1 }, (_, index) => `<a href="p${index + 1}.html">${index + 1}</a>`).join(" "),
        ),
        ...Object.fromEntries(
          Array.from({ length: count - 1 }, (_, index) => [
            `https://x.com/guide/p${index + 1}.html`,
            html(`page ${index + 1}`),
          ]),
        ),
      },
    });

    it("stops at 50 by default, saying it stopped at the limit", async () => {
      const { crawl, requested } = crawlOf(guide(60));
      const result = await crawl("https://x.com/guide/");
      expect(result.end).toBe("stoppedAtLimit");
      expect(result.items).toHaveLength(50);
      expect(requested()).toHaveLength(51);
    });

    it("can be raised up to 200, never above", async () => {
      const raised = crawlOf(guide(120));
      expect(await raised.crawl("https://x.com/guide/", { maxPages: 100 })).toMatchObject({ end: "stoppedAtLimit" });
      const capped = crawlOf(guide(210));
      const result = await capped.crawl("https://x.com/guide/", { maxPages: 500 });
      expect(result.items).toHaveLength(200);
      expect(result.end).toBe("stoppedAtLimit");
    });

    it("isn't reported when the pages run out exactly at it", async () => {
      const { crawl } = crawlOf(guide(5));
      expect(await crawl("https://x.com/guide/", { maxPages: 5 })).toMatchObject({ end: "done" });
    });
  });

  describe("politeness, progress and cancelling", () => {
    const site: FakeSite = {
      pages: {
        "https://x.com/guide/": html(`<a href="a.html">A</a> <a href="b.html">B</a> <a href="c.html">C</a>`),
        "https://x.com/guide/a.html": html(`A`),
        "https://x.com/guide/b.html": html(`B`),
        "https://x.com/guide/c.html": html(`C`),
      },
    };

    it("makes one request at a time, pausing between them", async () => {
      const { crawl, fetcher } = crawlOf(site, undefined, 25);
      await crawl("https://x.com/guide/");
      expect(fetcher.maxInFlight).toBe(1);
      const times = fetcher.requests.map((request) => request.at);
      expect(times).toHaveLength(5);
      for (let index = 1; index < times.length; index++) {
        expect(times[index]! - times[index - 1]!).toBeGreaterThanOrEqual(20);
      }
    });

    it("reports progress before each item: how many were found so far and what is being fetched", async () => {
      const { crawl } = crawlOf(site);
      const progress: CrawlProgress[] = [];
      await crawl("https://x.com/guide/", { onProgress: (report) => progress.push(report) });
      expect(progress).toEqual([
        { found: 0, fetching: "https://x.com/guide/", rendering: false },
        // It has nothing readable: the browser is tried, and none is found.
        { found: 0, fetching: "https://x.com/guide/", rendering: true },
        { found: 1, fetching: "https://x.com/guide/a.html", rendering: false },
        { found: 2, fetching: "https://x.com/guide/b.html", rendering: false },
        { found: 3, fetching: "https://x.com/guide/c.html", rendering: false },
      ]);
    });

    it("keeps what was found when cancelled between items", async () => {
      const { crawl, requested } = crawlOf(site);
      const controller = new AbortController();
      const result = await crawl("https://x.com/guide/", {
        signal: controller.signal,
        onProgress: ({ found }) => {
          if (found === 2) controller.abort();
        },
      });
      expect(result.end).toBe("cancelled");
      expect(addresses(result.items)).toEqual(["https://x.com/guide/", "https://x.com/guide/a.html"]);
      expect(requested()).not.toContain("https://x.com/guide/c.html");
    });

    it("keeps what was found when cancelled during a fetch, dropping the item being fetched", async () => {
      const { crawl } = crawlOf({
        pages: { ...site.pages, "https://x.com/guide/b.html": { hang: true } },
      });
      const controller = new AbortController();
      const crawling = crawl("https://x.com/guide/", {
        signal: controller.signal,
        onProgress: ({ fetching }) => {
          if (fetching.endsWith("b.html")) setTimeout(() => controller.abort(), 10);
        },
      });
      const result = await crawling;
      expect(result.end).toBe("cancelled");
      expect(addresses(result.items)).toEqual(["https://x.com/guide/", "https://x.com/guide/a.html"]);
    });

    it("stops pausing as soon as it is cancelled", async () => {
      const { crawl } = crawlOf(site, undefined, 60_000);
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 10);
      const result = await crawl("https://x.com/guide/", { signal: controller.signal });
      expect(result).toEqual({ end: "cancelled", items: [], noBrowser: false });
    });
  });

  describe("keeping what was fetched", () => {
    it("hands each fetched original over as it arrives, before the next request, holding no bytes itself", async () => {
      const { crawl, kept } = crawlOf({
        pages: {
          "https://x.com/guide/": html(`<a href="a.html">A</a> <a href="copy.html">Copy</a> <a href="b.pdf">B</a>`),
          "https://x.com/guide/a.html": html(`A`),
          "https://x.com/guide/copy.html": html(`A`),
          "https://x.com/guide/b.pdf": { contentType: "application/pdf", body: "%PDF-1.4 b" },
        },
      });
      const { items } = await crawl("https://x.com/guide/");
      expect(items.map((item) => item.kind)).toEqual(["fetched", "fetched", "duplicate", "fetched"]);
      // robots.txt is the first request; each original is kept before the next page is asked for.
      expect([...kept.values()].map(({ original, requestsSoFar }) => [original.address, requestsSoFar])).toEqual([
        ["https://x.com/guide/", 2],
        ["https://x.com/guide/a.html", 3],
        ["https://x.com/guide/b.pdf", 5],
      ]);
      expect(kept.get(items[3]!.kind === "fetched" ? items[3]!.sha256 : "")).toMatchObject({
        original: {
          address: "https://x.com/guide/b.pdf",
          finalAddress: "https://x.com/guide/b.pdf",
          type: "pdf",
          contentType: "application/pdf",
        },
        bytes: new TextEncoder().encode("%PDF-1.4 b"),
      });
      for (const item of items) expect(item).not.toHaveProperty("bytes");
    });
  });

  describe("finding pages again", () => {
    const site = (): FakeSite => ({
      pages: {
        "https://x.com/guide/": {
          ...html(`<a href="a.html">A</a> <a href="b.html">B</a>`),
          etag: '"home-1"',
        },
        "https://x.com/guide/a.html": { ...html(`A`), lastModified: "Mon, 05 Oct 2026 10:00:00 GMT" },
        "https://x.com/guide/b.html": html(`B`),
      },
    });

    it("asks for each page it holds only if it changed, reusing what it holds on 304", async () => {
      const { crawl, fetcher } = crawlOf(site());
      const first = await crawl("https://x.com/guide/");
      fetcher.requests.length = 0;
      const keptAgain: string[] = [];

      const second = await crawl("https://x.com/guide/", {
        keep: async (original) => {
          keptAgain.push(original.address);
        },
      });

      expect(second).toEqual(first);
      expect(fetcher.requests.map(({ url, validators }) => [url, validators])).toEqual([
        ["https://x.com/robots.txt", {}],
        ["https://x.com/guide/", { etag: '"home-1"' }],
        ["https://x.com/guide/a.html", { lastModified: "Mon, 05 Oct 2026 10:00:00 GMT" }],
        // A server that sent no validators is asked again in full.
        ["https://x.com/guide/b.html", {}],
      ]);
      // What it reused is handed over again, so the crawl lists it as it did.
      expect(keptAgain).toEqual(["https://x.com/guide/", "https://x.com/guide/a.html", "https://x.com/guide/b.html"]);
    });

    it("gets a page that changed in full", async () => {
      const { crawl, fetcher, kept } = crawlOf(site());
      await crawl("https://x.com/guide/");
      fetcher.site.pages["https://x.com/guide/"] = {
        ...html(`<a href="a.html">A</a> <a href="c.html">C</a>`),
        etag: '"home-2"',
      };
      fetcher.site.pages["https://x.com/guide/c.html"] = html(`C`);

      const { items } = await crawl("https://x.com/guide/");

      expect(addresses(items)).toEqual([
        "https://x.com/guide/",
        "https://x.com/guide/a.html",
        "https://x.com/guide/c.html",
      ]);
      expect(items[0]).toMatchObject({ validators: { etag: '"home-2"' } });
      expect(new TextDecoder().decode(kept.get(items[0]!.kind === "fetched" ? items[0]!.sha256 : "")?.bytes)).toContain(
        "c.html",
      );
    });

    it("doesn't pause after a request answered 304", async () => {
      const { crawl, fetcher } = crawlOf(site(), undefined, 150);
      await crawl("https://x.com/guide/");
      fetcher.requests.length = 0;

      await crawl("https://x.com/guide/");

      const times = fetcher.requests.map((request) => request.at);
      const gaps = times.slice(1).map((time, index) => time - times[index]!);
      // robots.txt → the link (paused); 304 → a.html; 304 → b.html.
      expect(gaps[0]).toBeGreaterThanOrEqual(140);
      expect(gaps[1]).toBeLessThan(100);
      expect(gaps[2]).toBeLessThan(100);
    });
  });

  describe("duplicates and failures", () => {
    it("keeps identical content once, marking the copies as duplicates of the first", async () => {
      const { crawl, requested } = crawlOf({
        pages: {
          "https://x.com/guide/": html(`<a href="a.html">A</a> <a href="index.html">Index</a>`),
          "https://x.com/guide/a.html": html(`<a href="from-a.html">from A</a>`),
          "https://x.com/guide/index.html": html(`<a href="a.html">A</a> <a href="index.html">Index</a>`),
        },
      });
      const { items } = await crawl("https://x.com/guide/");
      expect(items).toHaveLength(4);
      const [first, , copy] = items;
      expect(copy).toMatchObject({
        kind: "duplicate",
        address: "https://x.com/guide/index.html",
        duplicateOf: "https://x.com/guide/",
      });
      expect(first?.kind === "fetched" && copy?.kind === "duplicate" && copy.sha256 === first.sha256).toBe(true);
      expect(first?.kind === "fetched" && first.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(requested()).toContain("https://x.com/guide/from-a.html");
    });

    it("records each failure with its problem and carries on", async () => {
      const { crawl } = crawlOf(
        {
          pages: {
            "https://x.com/guide/": html(
              `<a href="missing.html">404</a> <a href="slow.html">slow</a> <a href="big.pdf">big</a> <a href="down.html">down</a> <a href="ok.html">ok</a>`,
            ),
            "https://x.com/guide/slow.html": { hang: true },
            "https://x.com/guide/big.pdf": { contentType: "application/pdf", body: new Uint8Array(2048) },
            "https://x.com/guide/down.html": { unreachable: true },
            "https://x.com/guide/ok.html": html(`ok`),
          },
        },
        { timeoutMs: 30, maxBytes: 1024, maxRedirects: 5 },
      );
      const { end, items } = await crawl("https://x.com/guide/");
      expect(end).toBe("done");
      expect(items.slice(1)).toEqual([
        {
          kind: "failed",
          address: "https://x.com/guide/missing.html",
          type: "html",
          problem: { kind: "status", status: 404 },
        },
        {
          kind: "failed",
          address: "https://x.com/guide/slow.html",
          type: "html",
          problem: { kind: "timeout", seconds: 0.03 },
        },
        {
          kind: "failed",
          address: "https://x.com/guide/big.pdf",
          type: "pdf",
          problem: { kind: "tooLarge", megabytes: 1024 / (1024 * 1024) },
        },
        { kind: "failed", address: "https://x.com/guide/down.html", type: "html", problem: { kind: "unreachable" } },
        expect.objectContaining({ kind: "fetched", address: "https://x.com/guide/ok.html" }),
      ]);
    });
  });

  describe("pages built by JavaScript, and sites that ask it to slow down", () => {
    const words = (count: number): string => Array.from({ length: count }, (_, i) => `rain${i}`).join(" ");
    const readable = html(`<a href="b.html">B</a> <a href="notes.pdf">Notes</a><p>${words(40)}</p>`);
    // A page whose plain fetch is a shell, rendered with its text and a link; another page; a file.
    const site = (): FakeSite => ({
      pages: {
        "https://x.com/guide/a.html": html(`<div id="app"></div>`),
        "https://x.com/guide/b.html": html(`<div id="app"></div>`),
        "https://x.com/guide/notes.pdf": { contentType: "application/pdf", body: "%PDF-1.4" },
      },
    });

    // A crawler on the fake site and the fake browser, whose waits are recorded (and the pauses `pauseMs` long) and
    // end at once unless the test says otherwise; its clock stands at `now`.
    function crawlerOf(fakeSite: FakeSite, pauseMs = 1000) {
      const fetcher = createFakeSiteFetcher(fakeSite);
      const renderer = createFakePageRenderer({
        pages: { "https://x.com/guide/a.html": { html: `<html>${readable.body as string}</html>` } },
      });
      const waits: number[] = [];
      const steps: string[] = [];
      const now = Date.parse("Sat, 31 Oct 2026 12:00:00 GMT");
      let onWait = async (): Promise<boolean> => true;
      const crawler = createCrawler({
        fetcher: {
          get: (address, options) => {
            steps.push(`fetch ${address}`);
            return fetcher.get(address, options);
          },
          post: (address, body, options) => fetcher.post(address, body, options),
        },
        renderer: {
          session: () => {
            const session = renderer.session();
            return {
              render: (address, options) => {
                steps.push(`render ${address}`);
                return session.render(address, options);
              },
              close: () => session.close(),
            };
          },
        },
        pauseMs,
        sleep: async (ms) => {
          if (ms > 0) {
            waits.push(ms);
            steps.push(`wait ${ms}`);
          }
          return onWait();
        },
        now: () => now,
      });
      return {
        fetcher,
        renderer,
        waits,
        steps,
        crawler,
        whenWaiting: (wait: () => Promise<boolean>) => (onWait = wait),
      };
    }

    it("pauses before a render as before a fetch", async () => {
      const { crawler, steps, renderer } = crawlerOf(site());
      renderer.pages["https://x.com/guide/b.html"] = { html: `<p>${words(30)}</p>` };
      const result = await crawler.crawl("https://x.com/guide/a.html", { reach: "linked", clicks: 1 });
      expect(addresses(result.items)).toEqual([
        "https://x.com/guide/a.html",
        "https://x.com/guide/b.html",
        "https://x.com/guide/notes.pdf",
      ]);
      expect(steps).toEqual([
        "fetch https://x.com/robots.txt",
        "wait 1000",
        "fetch https://x.com/guide/a.html",
        "wait 1000",
        "render https://x.com/guide/a.html",
        "wait 1000",
        "render https://x.com/guide/b.html",
        "wait 1000",
        "fetch https://x.com/guide/notes.pdf",
      ]);
    });

    it("asks a page answered 429 once more after its Retry-After, in seconds or as a date", async () => {
      for (const [retryAfter, wait] of [
        ["5", 5000],
        ["Sat, 31 Oct 2026 12:00:20 GMT", 20_000],
        ["Sat, 31 Oct 2026 11:00:00 GMT", 0],
        [undefined, 10_000],
        ["soon", 10_000],
        ["3600", 60_000],
      ] as const) {
        const { crawler, fetcher, waits, whenWaiting } = crawlerOf({ pages: {} }, 0);
        fetcher.site.pages["https://x.com/guide/"] = {
          status: 429,
          ...(retryAfter === undefined ? {} : { headers: { "retry-after": retryAfter } }),
        };
        // The site answers once the crawl has waited after its 429.
        whenWaiting(async () => {
          if (fetcher.requests.some(({ url }) => url === "https://x.com/guide/")) {
            fetcher.site.pages["https://x.com/guide/"] = readable;
          }
          return true;
        });
        const result = await crawler.crawl("https://x.com/guide/", { maxPages: 1 });
        expect(result.items, String(retryAfter)).toEqual([expect.objectContaining({ kind: "fetched" })]);
        expect(waits, String(retryAfter)).toEqual(wait === 0 ? [] : [wait]);
      }
    });

    it("lists a page answered 429 twice as failed with its status, and carries on", async () => {
      const { crawler, fetcher, waits } = crawlerOf(site(), 0);
      fetcher.site.pages["https://x.com/guide/"] = readable;
      fetcher.site.pages["https://x.com/guide/b.html"] = { status: 429, headers: { "retry-after": "2" } };
      const result = await crawler.crawl("https://x.com/guide/");
      expect(result.items).toEqual([
        expect.objectContaining({ kind: "fetched", address: "https://x.com/guide/" }),
        {
          kind: "failed",
          address: "https://x.com/guide/b.html",
          type: "html",
          problem: { kind: "status", status: 429 },
        },
        expect.objectContaining({ kind: "fetched", address: "https://x.com/guide/notes.pdf" }),
      ]);
      expect(waits).toEqual([2000]);
    });

    it("renders a page answered 429 once more after its Retry-After", async () => {
      const { crawler, renderer, waits, steps, whenWaiting } = crawlerOf(site(), 0);
      const rendered = renderer.pages["https://x.com/guide/a.html"]!;
      renderer.pages["https://x.com/guide/a.html"] = { problem: { kind: "status", status: 429 }, retryAfter: "7" };
      whenWaiting(async () => {
        if (renderer.renders.length > 0) renderer.pages["https://x.com/guide/a.html"] = rendered;
        return true;
      });
      const result = await crawler.crawl("https://x.com/guide/a.html", { maxPages: 1 });
      expect(result.items).toEqual([
        expect.objectContaining({ kind: "fetched", address: "https://x.com/guide/a.html" }),
      ]);
      expect(waits).toEqual([7000]);
      expect(steps.filter((step) => step.startsWith("render"))).toHaveLength(2);
    });

    it("stops waiting for a Retry-After when cancelled", async () => {
      const { crawler, fetcher, whenWaiting } = crawlerOf({ pages: {} }, 0);
      fetcher.site.pages["https://x.com/guide/"] = { status: 429, headers: { "retry-after": "60" } };
      whenWaiting(async () => false);
      expect(await crawler.crawl("https://x.com/guide/")).toEqual({ end: "cancelled", items: [], noBrowser: false });
    });
  });

  describe("Notion sites, read from Notion's page data", () => {
    const site = "https://study.notion.site";
    const page = (digit: number): string => `${site}/${String(digit).repeat(32)}`;
    const start = `${site}/Guide-${"1".repeat(32)}`;
    const text = (name: string): string => Array.from({ length: 40 }, (_, i) => `${name}${i}`).join(" ");
    const read = (name: string, links: string[] = []) => ({
      html: `<html><head><title>${name}</title></head><body><main><h1>${name}</h1><p>${text(name)}</p></main></body></html>`,
      links,
    });

    // A crawler on a Notion site whose page data gives the start page, which holds sub-pages 2 and 3 (2 holds 4, and
    // links back to the start; 4 holds 5), with the fake browser and the waits recorded (ending at once unless the
    // test says otherwise).
    function notionCrawlerOf(pauseMs = 0) {
      const fetcher = createFakeSiteFetcher({ pages: { [`${site}/robots.txt`]: robots("") } });
      const notion = createFakeNotionPages({
        [start]: read("Guide", [page(2), page(3)]),
        [page(2)]: read("Two", [page(4), start]),
        [page(3)]: read("Three"),
        [page(4)]: read("Four", [page(5)]),
        [page(5)]: read("Five"),
      });
      const renderer = createFakePageRenderer();
      const waits: number[] = [];
      const progress: CrawlProgress[] = [];
      const kept: Array<{ original: FetchedOriginal; bytes: Uint8Array }> = [];
      let onWait = async (): Promise<boolean> => true;
      const crawler = createCrawler({
        fetcher,
        renderer,
        notion,
        pauseMs,
        sleep: async (ms) => {
          if (ms > 0) waits.push(ms);
          return onWait();
        },
      });
      return {
        fetcher,
        notion,
        renderer,
        waits,
        progress,
        kept,
        whenWaiting: (wait: () => Promise<boolean>) => (onWait = wait),
        crawl: (options: CrawlOptions = {}) =>
          crawler.crawl(start, {
            reach: "linked",
            onProgress: (step) => progress.push(step),
            keep: async (original, bytes) => void kept.push({ original, bytes }),
            ...options,
          }),
      };
    }

    it("reads its pages from the page data, never the browser nor a plain fetch, sub-pages a click further", async () => {
      const { crawl, fetcher, notion, renderer, progress, kept } = notionCrawlerOf();
      const result = await crawl({ clicks: 2 });
      expect(result.end).toBe("done");
      expect(addresses(result.items)).toEqual([start, page(2), page(3), page(4)]);
      expect(notion.reads).toEqual([start, page(2), page(3), page(4)]);
      expect(renderer.renders).toEqual([]);
      expect(fetcher.requests.map(({ url }) => url)).toEqual([`${site}/robots.txt`]);
      expect(progress.every(({ rendering }) => !rendering)).toBe(true);
      expect(result.items[0]).toMatchObject({
        kind: "fetched",
        finalAddress: start,
        type: "html",
        contentType: "text/html; charset=utf-8",
        validators: {},
      });
      // Its id is its main text's hash, as a rendered page's is.
      const [{ original, bytes }] = kept as [{ original: FetchedOriginal; bytes: Uint8Array }];
      expect(original.sha256).toBe(renderedPageId(bytes, original.contentType));
      expect(new TextDecoder().decode(bytes)).toBe(read("Guide").html);
    });

    it("reads a page once, whatever the address naming its id", async () => {
      const { crawl, notion } = notionCrawlerOf();
      notion.pages[page(2)] = read("Two", [page(1), `${site}/Three-${"3".repeat(32)}`]);
      await crawl({ clicks: 2 });
      expect(notion.reads).toEqual([start, page(2), page(3)]);
    });

    it("reads only the page and its sub-pages at 1 click", async () => {
      const { crawl } = notionCrawlerOf();
      expect(addresses((await crawl({ clicks: 1 })).items)).toEqual([start, page(2), page(3)]);
    });

    it("lists a page whose main text was read already as a duplicate", async () => {
      const { crawl, notion } = notionCrawlerOf();
      notion.pages[page(3)] = { ...read("Two"), title: "Copy" };
      const { items } = await crawl({ clicks: 1 });
      expect(items[2]).toMatchObject({ kind: "duplicate", address: page(3), duplicateOf: page(2) });
    });

    it("goes by robots.txt for the sub-pages", async () => {
      const { crawl, fetcher, notion } = notionCrawlerOf();
      fetcher.site.pages[`${site}/robots.txt`] = robots(`User-agent: *\nDisallow: /${"3".repeat(32)}`);
      await crawl({ clicks: 1 });
      expect(notion.reads).toEqual([start, page(2)]);
    });

    it("pauses before each page read, as before a fetch", async () => {
      const { crawl, waits } = notionCrawlerOf(1000);
      await crawl({ clicks: 1 });
      expect(waits).toEqual([1000, 1000, 1000]);
    });

    it("renders the page in the browser when Notion's format changed, and the site's other pages too", async () => {
      const { crawl, fetcher, notion, renderer, progress } = notionCrawlerOf();
      notion.pages[start] = { unsupported: true };
      renderer.pages[start] = { html: `<html><a href="${page(2)}">Two</a><p>${text("Rendered")}</p></html>` };
      renderer.pages[page(2)] = { html: `<html><p>${text("RenderedTwo")}</p></html>` };
      const { items } = await crawl({ clicks: 1 });
      expect(addresses(items)).toEqual([start, page(2)]);
      expect(items.every(({ kind }) => kind === "fetched")).toBe(true);
      expect(notion.reads).toEqual([start]);
      expect(renderer.renders).toEqual([start, page(2)]);
      expect(fetcher.requests.map(({ url }) => url)).toEqual([`${site}/robots.txt`]);
      expect(progress.at(-1)).toMatchObject({ rendering: true });
    });

    it("renders the site's pages in the browser when the page data can't be reached", async () => {
      const { crawl, notion, renderer } = notionCrawlerOf();
      notion.pages[start] = { problem: { kind: "unreachable" } };
      renderer.pages[start] = { html: `<html><a href="${page(2)}">Two</a><p>${text("Rendered")}</p></html>` };
      await crawl({ clicks: 1 });
      expect(notion.reads).toEqual([start]);
      expect(renderer.renders).toEqual([start, page(2)]);
    });

    it("renders one page Notion answers with an error status, reading the site's others from the page data", async () => {
      const { crawl, notion, renderer } = notionCrawlerOf();
      notion.pages[page(2)] = { problem: { kind: "status", status: 400 } };
      renderer.pages[page(2)] = { html: `<html><p>${text("RenderedTwo")}</p></html>` };
      const { items } = await crawl({ clicks: 1 });
      expect(items.map(({ kind }) => kind)).toEqual(["fetched", "fetched", "fetched"]);
      expect(notion.reads).toEqual([start, page(2), page(3)]);
      expect(renderer.renders).toEqual([page(2)]);
    });

    it("asks once more after the Retry-After when Notion answers 429, never rendering the page", async () => {
      const { crawl, notion, renderer, waits, whenWaiting } = notionCrawlerOf();
      notion.pages[start] = { problem: { kind: "status", status: 429 }, retryAfter: "5" };
      whenWaiting(async () => {
        if (notion.reads.length > 0) notion.pages[start] = read("Guide");
        return true;
      });
      const { items } = await crawl({ clicks: 1 });
      expect(items).toEqual([expect.objectContaining({ kind: "fetched", address: start })]);
      expect(waits).toEqual([5000]);
      expect(notion.reads).toEqual([start, start]);
      expect(renderer.renders).toEqual([]);
    });

    it("lists a page Notion answers 429 twice as failed with its status", async () => {
      const { crawl, notion, renderer, waits } = notionCrawlerOf();
      notion.pages[page(3)] = { problem: { kind: "status", status: 429 } };
      const { items } = await crawl({ clicks: 1 });
      expect(items[2]).toEqual({
        kind: "failed",
        address: page(3),
        type: "html",
        problem: { kind: "status", status: 429 },
      });
      expect(waits).toEqual([10_000]);
      expect(renderer.renders).toEqual([]);
    });

    it("fetches a Notion site's address that names no page as any page", async () => {
      const { fetcher, notion, renderer } = notionCrawlerOf();
      fetcher.site.pages[`${site}/`] = html(`<p>${text("Home")}</p>`);
      const crawler = createCrawler({ fetcher, renderer, notion, pauseMs: 0 });
      expect((await crawler.crawl(`${site}/`)).items).toEqual([expect.objectContaining({ kind: "fetched" })]);
      expect(notion.reads).toEqual([]);
    });
  });
});
