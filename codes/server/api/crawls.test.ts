import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFetchedPagesStore } from "../web/fetchedPages";
import type { FakePage } from "../web/fakeSiteFetcher";
import { createTestApp, readEvents, setLanguage, type TestApp } from "./testApp";

const html = (body: string): FakePage => ({ contentType: "text/html; charset=utf-8", body: `<html>${body}</html>` });
// A paragraph of `count` words.
const words = (count: number, word = "rain"): string =>
  `<p>${Array.from({ length: count }, (_, i) => `${word}${i}`).join(" ")}</p>`;

let app: TestApp;

beforeEach(async () => {
  app = await createTestApp();
});

afterEach(async () => {
  await app.cleanup();
});

function startCrawl(body: unknown): Promise<Response> {
  return app.request("/api/crawls", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views are checked field by field
async function readCrawl(id: string): Promise<any> {
  return (await app.request(`/api/crawls/${id}`)).json();
}

// Starts a crawl and follows its events to the last, which the stream ends with.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- views are checked field by field
async function crawlToEnd(url: string, maxPages?: number): Promise<any> {
  const response = await startCrawl({ url, maxPages });
  expect(response.status).toBe(201);
  const { id } = await response.json();
  const events = readEvents(await app.request(`/api/crawls/${id}/events`));
  let view = await events.next();
  while (view.state === "running") view = await events.next();
  expect(await events.ended()).toBe(true);
  return view;
}

describe("Crawl API", () => {
  beforeEach(() => {
    Object.assign(app.web.site.pages, {
      "https://x.com/robots.txt": { contentType: "text/plain", body: "" },
      "https://x.com/guide/": html(
        `<head><title>The water cycle</title></head><body><nav><a href="a.html">A</a> <a href="b.html">B</a>
         <a href="same-title.html">Same</a> <a href="odd.html">Odd</a> <a href="copy-of-a.html">Copy</a>
         <a href="missing.html">Missing</a> <a href="app.html">App</a> <a href="notes.txt">Notes</a>
         <a href="manual.pdf">Manual</a></nav><main>${words(40)}</main></body>`,
      ),
      "https://x.com/guide/a.html": html(`<body><h1>Evaporation</h1>${words(35, "sun")}</body>`),
      "https://x.com/guide/b.html": html(`<body>${words(31, "cloud")}</body>`),
      "https://x.com/guide/same-title.html": html(
        `<head><title>The water cycle</title></head><body>${words(30, "snow")}</body>`,
      ),
      "https://x.com/guide/odd.html": html(
        `<head><title>Rain / snow: why? &lt;really&gt;</title></head><body>${words(30, "hail")}</body>`,
      ),
      "https://x.com/guide/copy-of-a.html": html(`<body><h1>Evaporation</h1>${words(35, "sun")}</body>`),
      "https://x.com/guide/app.html": html(`<head><title>App</title></head><body><div id="root"></div></body>`),
      "https://x.com/guide/notes.txt": { contentType: "text/plain", body: "Notes on rain and snow." },
      "https://x.com/guide/manual.pdf": { contentType: "application/pdf", body: "%PDF-1.4 manual" },
    } satisfies Record<string, FakePage>);
    // The app's page is still empty once rendered.
    app.browser.pages["https://x.com/guide/app.html"] = {
      html: `<html><head><title>App</title></head><body><div id="root"></div></body></html>`,
    };
  });

  it("lists each found item with its name, address, type, words, readability and problem", async () => {
    const crawl = await crawlToEnd("https://x.com/guide/");
    expect(crawl).toMatchObject({ url: "https://x.com/guide/", maxPages: 50, state: "done" });
    expect(crawl.items).toEqual([
      expect.objectContaining({ name: "The water cycle.html", address: "https://x.com/guide/", type: "html" }),
      expect.objectContaining({ name: "Evaporation.html", address: "https://x.com/guide/a.html", words: 36 }),
      expect.objectContaining({ name: "b.html", address: "https://x.com/guide/b.html", words: 31 }),
      expect.objectContaining({ name: "The water cycle (2).html", address: "https://x.com/guide/same-title.html" }),
      expect.objectContaining({ name: "Rain - snow_ why_ _really_.html", address: "https://x.com/guide/odd.html" }),
      // The copy of a.html is kept once, as a.html.
      {
        id: null,
        name: "missing.html",
        address: "https://x.com/guide/missing.html",
        type: "html",
        words: null,
        readable: false,
        problem: "The site answered with HTTP status 404.",
        alreadyFetched: false,
      },
      expect.objectContaining({ name: "App.html", words: 0, readable: false }),
      expect.objectContaining({ name: "notes.txt", type: "txt", words: 5, readable: true }),
      expect.objectContaining({ name: "manual.pdf", type: "pdf", words: null, readable: true }),
    ]);
    expect(crawl.items[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{64}$/),
      name: "The water cycle.html",
      address: "https://x.com/guide/",
      type: "html",
      words: 40,
      readable: true,
      alreadyFetched: false,
    });
    expect(new Set(crawl.items.map((item: { id: string }) => item.id)).size).toBe(crawl.items.length);
  });

  it("keeps each fetched original in the fetched-pages store, by its id", async () => {
    app.web.site.pages["https://x.com/guide/a.html"] = { status: 302, location: "/guide/sun.html" };
    app.web.site.pages["https://x.com/guide/sun.html"] = html(`<body><h1>Evaporation</h1>${words(35, "sun")}</body>`);
    const crawl = await crawlToEnd("https://x.com/guide/");
    const store = createFetchedPagesStore(app.folders.cacheDir);
    const [home, sun] = crawl.items;
    expect(await store.read(home.id)).toEqual({
      page: {
        sha256: home.id,
        address: "https://x.com/guide/",
        finalAddress: "https://x.com/guide/",
        title: "The water cycle",
        type: "html",
        contentType: "text/html; charset=utf-8",
        fetchedAt: expect.any(String),
      },
      bytes: new TextEncoder().encode(app.web.site.pages["https://x.com/guide/"]!.body as string),
    });
    expect((await store.read(sun.id))?.page).toMatchObject({
      address: "https://x.com/guide/a.html",
      finalAddress: "https://x.com/guide/sun.html",
      title: "Evaporation",
    });
    const pdf = crawl.items.find((item: { type: string }) => item.type === "pdf");
    expect((await store.read(pdf.id))?.page).toMatchObject({ title: null, contentType: "application/pdf" });
  });

  it("keeps each fetched original in the store as it arrives, while the crawl goes on", async () => {
    app.web.site.pages["https://x.com/guide/b.html"] = { hang: true };
    const { id } = await (await startCrawl({ url: "https://x.com/guide/" })).json();
    await vi.waitFor(async () => expect((await readCrawl(id)).fetching).toBe("https://x.com/guide/b.html"));

    const store = createFetchedPagesStore(app.folders.cacheDir);
    const sha256Of = (address: string) =>
      createHash("sha256")
        .update(app.web.site.pages[address]!.body as string)
        .digest("hex");
    expect((await store.read(sha256Of("https://x.com/guide/")))?.page.title).toBe("The water cycle");
    expect((await store.read(sha256Of("https://x.com/guide/a.html")))?.page.title).toBe("Evaporation");
    await app.request(`/api/crawls/${id}/cancel`, { method: "POST" });
  });

  it("names a page by its final address when it was redirected", async () => {
    app.web.site.pages["https://x.com/guide/old.html"] = { status: 301, location: "/guide/new.html" };
    app.web.site.pages["https://x.com/guide/new.html"] = html(`<body>${words(30)}</body>`);
    const crawl = await crawlToEnd("https://x.com/guide/old.html");
    expect(crawl.items).toEqual([
      expect.objectContaining({ name: "new.html", address: "https://x.com/guide/new.html", readable: true }),
    ]);
  });

  it("counts the items left out because an earlier one has their content", async () => {
    const crawl = await crawlToEnd("https://x.com/guide/");
    // copy-of-a.html is a.html again.
    expect(crawl).toMatchObject({ state: "done", duplicates: 1 });
  });

  it("stops at the limit and says so", async () => {
    const crawl = await crawlToEnd("https://x.com/guide/", 2);
    expect(crawl).toMatchObject({ state: "stoppedAtLimit", maxPages: 2, duplicates: 0 });
    expect(crawl.items.map((item: { address: string }) => item.address)).toEqual([
      "https://x.com/guide/",
      "https://x.com/guide/a.html",
    ]);
  });

  it("marks what an earlier crawl fetched as already fetched, even after the app restarts", async () => {
    const first = await crawlToEnd("https://x.com/guide/");
    expect(first.items.some((item: { alreadyFetched: boolean }) => item.alreadyFetched)).toBe(false);
    app.web.site.pages["https://x.com/guide/b.html"] = html(`<body>${words(31, "changed")}</body>`);
    app.restart();
    // A finished crawl is kept until the app restarts.
    expect((await app.request(`/api/crawls/${first.id}`)).status).toBe(404);

    const second = await crawlToEnd("https://x.com/guide/");
    const alreadyFetched = Object.fromEntries(
      second.items.map((item: { name: string; alreadyFetched: boolean }) => [item.name, item.alreadyFetched]),
    );
    expect(alreadyFetched).toMatchObject({ "The water cycle.html": true, "b.html": false, "missing.html": false });
    expect(second.items.find((item: { name: string }) => item.name === "Evaporation.html")).toMatchObject({
      id: first.items[1].id,
      alreadyFetched: true,
    });
  });

  it("finds the same pages again quickly: an unchanged page isn't downloaded, and is listed as already fetched", async () => {
    const guide = app.web.site.pages["https://x.com/guide/"]!;
    app.web.site.pages["https://x.com/guide/"] = { ...guide, etag: '"guide-1"' };
    app.web.site.pages["https://x.com/guide/a.html"] = {
      ...app.web.site.pages["https://x.com/guide/a.html"]!,
      lastModified: "Mon, 05 Oct 2026 10:00:00 GMT",
    };
    const first = await crawlToEnd("https://x.com/guide/");
    app.restart();
    app.web.requests.length = 0;

    const second = await crawlToEnd("https://x.com/guide/");

    const asked = (address: string) => app.web.requests.find((request) => request.url === address)?.validators;
    expect(asked("https://x.com/guide/")).toEqual({ etag: '"guide-1"' });
    expect(asked("https://x.com/guide/a.html")).toEqual({ lastModified: "Mon, 05 Oct 2026 10:00:00 GMT" });
    // A page whose server sent no validators is fetched in full again.
    expect(asked("https://x.com/guide/b.html")).toEqual({});
    expect(second.items).toEqual(
      first.items.map((item: { id: string | null }) => ({ ...item, alreadyFetched: item.id !== null })),
    );
  });

  it("keeps a finished crawl to read again", async () => {
    const crawl = await crawlToEnd("https://x.com/guide/");
    expect(await readCrawl(crawl.id)).toEqual(crawl);
  });

  it("reports the items found so far and the address being fetched, and a cancel keeps what was found", async () => {
    app.web.site.pages["https://x.com/guide/same-title.html"] = { hang: true };
    const { id } = await (await startCrawl({ url: "https://x.com/guide/" })).json();
    await vi.waitFor(async () => expect((await readCrawl(id)).fetching).toBe("https://x.com/guide/same-title.html"));

    const events = readEvents(await app.request(`/api/crawls/${id}/events`));
    expect(await events.next()).toEqual({
      id,
      url: "https://x.com/guide/",
      maxPages: 50,
      reach: "under",
      state: "running",
      found: 3,
      fetching: "https://x.com/guide/same-title.html",
      rendering: false,
    });
    const cancelled = await app.request(`/api/crawls/${id}/cancel`, { method: "POST" });
    expect(cancelled.status).toBe(200);
    const view = await cancelled.json();
    expect(view).toMatchObject({ state: "cancelled" });
    expect(view.items.map((item: { name: string }) => item.name)).toEqual([
      "The water cycle.html",
      "Evaporation.html",
      "b.html",
    ]);
    expect(await events.next()).toEqual(view);
    expect(await events.ended()).toBe(true);
  });

  it("answers a cancel of a finished crawl with how it ended", async () => {
    const crawl = await crawlToEnd("https://x.com/guide/");
    const response = await app.request(`/api/crawls/${crawl.id}/cancel`, { method: "POST" });
    expect(await response.json()).toEqual(crawl);
  });

  it("ends a crawl the site refuses with the refusal, in the Language", async () => {
    app.web.site.pages["https://x.com/robots.txt"] = { contentType: "text/plain", body: "User-agent: *\nDisallow: /" };
    const crawl = await crawlToEnd("https://x.com/guide/");
    expect(crawl).toEqual({
      id: crawl.id,
      url: "https://x.com/guide/",
      maxPages: 50,
      reach: "under",
      state: "refused",
      refusal:
        "This site asks not to be crawled. To study its pages, save them from your browser (Ctrl+S) and drop the files in.",
    });
    await setLanguage(app, "zh");
    expect((await readCrawl(crawl.id)).refusal).toBe(
      "这个网站要求不要被抓取。要学习它的网页，可以在浏览器里保存（Ctrl+S），再把文件拖进来。",
    );
  });

  it("words the items' problems in the Language", async () => {
    await setLanguage(app, "zh");
    const crawl = await crawlToEnd("https://x.com/guide/");
    expect(crawl.items.find((item: { name: string }) => item.name === "missing.html").problem).toBe(
      "网站返回了 HTTP 状态码 404。",
    );
  });

  it("refuses links on this computer as the crawl's refusal", async () => {
    const crawl = await crawlToEnd("http://localhost:4317/guide/");
    expect(crawl).toMatchObject({ state: "refused", refusal: "Addresses on this computer can't be fetched." });
  });

  it("refuses a link that isn't an http or https address, and a limit outside 1–200, before crawling", async () => {
    for (const [body, error] of [
      [{ url: "ftp://x.com/guide/" }, "Only http:// and https:// addresses can be fetched."],
      [{ url: "x.com guide" }, "This isn't a web address."],
      [{ url: "https://x.com/guide/", maxPages: 0 }, "Invalid request."],
      [{ url: "https://x.com/guide/", maxPages: 201 }, "Invalid request."],
      [{ url: "https://x.com/guide/", maxPages: 2.5 }, "Invalid request."],
      [{}, "Invalid request."],
    ] as const) {
      const response = await startCrawl(body);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error });
    }
    expect(app.web.requests).toEqual([]);
    await setLanguage(app, "zh");
    expect(await (await startCrawl({ url: "ftp://x.com/" })).json()).toEqual({
      error: "只能抓取 http:// 或 https:// 开头的网址。",
    });
  });

  it("answers 404 for a crawl it doesn't know", async () => {
    for (const path of ["/api/crawls/nope", "/api/crawls/nope/events"]) {
      expect((await app.request(path)).status).toBe(404);
    }
    expect((await app.request("/api/crawls/nope/cancel", { method: "POST" })).status).toBe(404);
  });
});
