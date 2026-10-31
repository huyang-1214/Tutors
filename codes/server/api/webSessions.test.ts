import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FetchedItem } from "../../shared/schemas";
import type { FakePage } from "../web/fakeSiteFetcher";
import { crawlToEnd, createTestApp, postSession, readView, sendCommand, setLanguage, type TestApp } from "./testApp";

const html = (body: string): FakePage => ({ contentType: "text/html; charset=utf-8", body: `<html>${body}</html>` });
// A paragraph of `count` words.
const words = (count: number, word = "rain"): string =>
  `<p>${Array.from({ length: count }, (_, i) => `${word}${i}`).join(" ")}</p>`;

const link = "https://x.com/guide/";
const underLink = { address: link, reach: "under" } as const;

let app: TestApp;

beforeEach(async () => {
  app = await createTestApp();
  Object.assign(app.web.site.pages, {
    "https://x.com/robots.txt": { contentType: "text/plain", body: "" },
    [link]: html(
      `<head><title>The water cycle</title></head><body><nav><a href="a.html">A</a> <a href="notes.txt">Notes</a></nav>
       <main>${words(40)}</main></body>`,
    ),
    "https://x.com/guide/a.html": html(`<body><h1>Evaporation</h1>${words(35, "sun")}</body>`),
    "https://x.com/guide/notes.txt": { contentType: "text/plain", body: "Notes on rain and snow." },
  } satisfies Record<string, FakePage>);
});

afterEach(async () => {
  await app.cleanup();
});

// What the form sends at Start for a crawl's items: each by its id, with the name it showed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- items are checked field by field
const ticked = (items: any[]) => items.map(({ id, name }) => ({ id, name }));

const sessionFolder = (sessionId: string) => join(app.folders.sessionsFolder, sessionId);

describe("a Session from a Web link", () => {
  it("makes each fetched item a Document with its address, and keeps the Web link", async () => {
    const crawl = await crawlToEnd(app, link);

    const response = await postSession(app, {
      name: "Water cycle",
      files: [],
      webLinks: [underLink],
      fetchedItems: ticked(crawl.items),
    });
    await app.whenIdle("Water cycle");

    expect(response.status).toBe(201);
    const { session } = await readView(app, "Water cycle");
    expect(session.webLinks).toEqual([underLink]);
    const [home, evaporation, notes] = crawl.items;
    expect(session.files).toEqual([
      {
        name: "The water cycle.html",
        type: "html",
        path: "docs/The water cycle.html",
        sha256: home.id,
        extractedPath: "docs/extracted/The water cycle.html.md",
        address: link,
      },
      {
        name: "Evaporation.html",
        type: "html",
        path: "docs/Evaporation.html",
        sha256: evaporation.id,
        extractedPath: "docs/extracted/Evaporation.html.md",
        address: "https://x.com/guide/a.html",
      },
      {
        name: "notes.txt",
        type: "txt",
        path: "docs/notes.txt",
        sha256: notes.id,
        address: "https://x.com/guide/notes.txt",
      },
    ]);
    // The page's main text only, under its title.
    const text = readFileSync(
      join(sessionFolder("Water cycle"), "docs", "extracted", "The water cycle.html.md"),
      "utf8",
    );
    expect(text.startsWith("# The water cycle\n")).toBe(true);
    expect(text).toContain("rain39");
    expect(text).not.toContain("Notes");
  });

  it("mixes fetched items with dropped files under the same naming rules", async () => {
    const crawl = await crawlToEnd(app, link);

    const response = await postSession(app, {
      name: "Water cycle",
      files: [{ name: "notes.txt", content: "My own notes." }],
      webLinks: [underLink],
      fetchedItems: ticked(crawl.items),
    });

    expect(response.status).toBe(201);
    const { session } = await readView(app, "Water cycle");
    expect(session.files.map(({ name, address }: { name: string; address?: string }) => [name, address])).toEqual([
      ["notes.txt", undefined],
      ["The water cycle.html", link],
      ["Evaporation.html", "https://x.com/guide/a.html"],
      ["notes (2).txt", "https://x.com/guide/notes.txt"],
    ]);
    expect(readFileSync(join(sessionFolder("Water cycle"), "docs", "notes (2).txt"), "utf8")).toBe(
      "Notes on rain and snow.",
    );
  });

  it("reads a page in the charset its server declared", async () => {
    // "中文" in GBK, served without a <meta charset>.
    const gbk = new Uint8Array([
      ...new TextEncoder().encode("<html><body><p>"),
      0xd6,
      0xd0,
      0xce,
      0xc4,
      ...new TextEncoder().encode("</p></body></html>"),
    ]);
    app.web.site.pages[link] = { contentType: "text/html; charset=gbk", body: gbk };
    // Two words aren't readable, so the page would be rendered: with no browser it is kept as fetched.
    app.browser.unavailable = true;
    const crawl = await crawlToEnd(app, link);

    await postSession(app, { name: "Chinese", files: [], fetchedItems: ticked(crawl.items) });

    const { session } = await readView(app, "Chinese");
    expect(readFileSync(join(sessionFolder("Chinese"), session.files[0].extractedPath), "utf8")).toBe("中文\n");
  });

  it("reads a kept page in its server's charset when a Copy converts it again", async () => {
    // "中文" in GBK, served without a <meta charset>.
    const gbk = new Uint8Array([
      ...new TextEncoder().encode("<html><body><p>"),
      0xd6,
      0xd0,
      0xce,
      0xc4,
      ...new TextEncoder().encode("</p></body></html>"),
    ]);
    app.web.site.pages[link] = { contentType: "text/html; charset=gbk", body: gbk };
    // Two words aren't readable, so the page would be rendered: with no browser it is kept as fetched.
    app.browser.unavailable = true;
    const crawl = await crawlToEnd(app, link);
    await postSession(app, { name: "Chinese", files: [], fetchedItems: ticked(crawl.items) });
    await app.whenIdle("Chinese");
    const { session } = await readView(app, "Chinese");
    // The conversion cache is emptied, so the copy converts the page again.
    for (const entry of readdirSync(app.folders.cacheDir)) {
      if (!entry.startsWith("fetched")) rmSync(join(app.folders.cacheDir, entry), { recursive: true, force: true });
    }

    const response = await postSession(app, {
      name: "Chinese copy",
      files: [],
      copiedFrom: "Chinese",
      keptFileNames: [session.files[0].name],
    });

    expect(response.status).toBe(201);
    const copy = (await readView(app, "Chinese copy")).session;
    expect(readFileSync(join(sessionFolder("Chinese copy"), copy.files[0].extractedPath), "utf8")).toBe("中文\n");
  });

  it("makes its Documents of what the crawl fetched, without fetching again, even after a restart", async () => {
    const crawl = await crawlToEnd(app, link);
    const fetches = app.web.requests.length;
    // The site has changed since: Start still uses what the crawl fetched.
    app.web.site.pages = {};
    app.restart();

    await postSession(app, { name: "Water cycle", files: [], fetchedItems: ticked(crawl.items) });
    await app.whenIdle("Water cycle");

    expect(app.web.requests).toHaveLength(fetches);
    const { session } = await readView(app, "Water cycle");
    expect(session.files.map(({ sha256 }: { sha256: string }) => sha256)).toEqual(
      crawl.items.map(({ id }: { id: string }) => id),
    );
    expect(session.briefing).toBeDefined();
  });

  it("takes each Document's address from the fetched-pages store, never from the request", async () => {
    const crawl = await crawlToEnd(app, link);
    const [home] = crawl.items;

    const response = await postSession(app, {
      name: "Water cycle",
      files: [],
      fetchedItems: [{ id: home.id, name: home.name, address: "javascript:alert(1)" } as FetchedItem],
    });

    expect(response.status).toBe(201);
    const { session } = await readView(app, "Water cycle");
    expect(session.files[0].address).toBe(link);
  });

  it.each([
    [
      "an item the fetched-pages store doesn't hold",
      { id: "0".repeat(64), name: "Gone.html" },
      "Gone.html isn't among the fetched pages any more. Find the pages again.",
    ],
    [
      "an id that isn't a content hash",
      { id: "../../settings", name: "Odd.html" },
      "Odd.html isn't among the fetched pages any more. Find the pages again.",
    ],
    ["an item with no name", { id: "0".repeat(64), name: "" }, "Invalid request."],
  ])("refuses %s, writing nothing", async (_, refused, error) => {
    const crawl = await crawlToEnd(app, link);

    const response = await postSession(app, {
      name: "Water cycle",
      files: [],
      fetchedItems: [...ticked(crawl.items), refused],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(readdirSync(app.folders.sessionsFolder)).toEqual([]);
  });

  it("refuses a Web link that isn't an http or https address", async () => {
    const response = await postSession(app, {
      name: "Water cycle",
      files: [{ name: "notes.txt", content: "My own notes." }],
      webLinks: [{ address: "file:///C:/secret.txt", reach: "under" }],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
  });

  it("is copied with its web Documents and Web links prefilled, and a kept web Document keeps its address", async () => {
    const crawl = await crawlToEnd(app, link);
    await postSession(app, {
      name: "Water cycle",
      files: [{ name: "mine.txt", content: "My own notes." }],
      webLinks: [underLink],
      fetchedItems: ticked(crawl.items).slice(0, 2),
    });
    await app.whenIdle("Water cycle");
    const [home, evaporation] = crawl.items;

    const prefill = await (await app.request("/api/sessions/Water%20cycle/copy-prefill")).json();

    expect(prefill.webLinks).toEqual([underLink]);
    expect(prefill.files).toEqual([
      { name: "mine.txt", sha256: expect.stringMatching(/^[0-9a-f]{64}$/), words: 3 },
      // "# The water cycle" and 40 words; "# Evaporation" and 35 words.
      { name: "The water cycle.html", sha256: home.id, address: link, words: 44 },
      { name: "Evaporation.html", sha256: evaporation.id, address: "https://x.com/guide/a.html", words: 37 },
    ]);

    await postSession(app, {
      name: "Water cycle copy",
      files: [],
      copiedFrom: "Water cycle",
      keptFileNames: ["The water cycle.html", "mine.txt"],
      webLinks: prefill.webLinks,
    });

    const { session } = await readView(app, "Water cycle copy");
    expect(session.webLinks).toEqual([underLink]);
    expect(session.files.map(({ name, address }: { name: string; address?: string }) => [name, address])).toEqual([
      ["The water cycle.html", link],
      ["mine.txt", undefined],
    ]);
  });

  it("cites a web Document on saved Lesson pages by its offline text, with its address shown", async () => {
    const crawl = await crawlToEnd(app, link);
    const source = { file: "The water cycle.html", heading: "The water cycle" };
    app.setReply("brief", () => ({
      summary: "Water moves between sea, sky and land.",
      ideas: [1, 2, 3, 4, 5].map((n) => ({
        title: `Idea ${n}`,
        description: `What idea ${n} says.`,
        sources: [source],
      })),
      glossary: [],
    }));
    app.setReply("lesson", () => ({
      title: "Why water rises",
      whyItMatters: "The sun lifts water as vapour.",
      sections: [{ heading: "The sun", text: "Warm water turns into vapour.", sources: [source] }],
      example: { text: "A sunny day at the sea.", source: { file: "notes.txt" } },
      recap: ["The sun warms water.", "Vapour rises."],
      buildsOnIdeaIds: [],
      referenceEntries: [],
      quiz: [1, 2].map((n) => ({
        question: `What lifts water (${n})?`,
        kind: "single",
        choices: ["Heat from sun", "Wind across waves", "Cold air above"],
        correctIndexes: [0],
        explanation: "Heat makes vapour.",
      })),
    }));
    await postSession(app, { name: "Water cycle", files: [], fetchedItems: ticked(crawl.items), startWith: "learn" });
    await app.whenIdle("Water cycle");
    await sendCommand(app, "Water cycle", { type: "learnAcceptBriefing" });
    await app.whenIdle("Water cycle");

    const page = readFileSync(
      join(sessionFolder("Water cycle"), "learn", "lessons", "0001-why-water-rises.html"),
      "utf8",
    );
    expect(page).toContain(
      '<a href="../../docs/extracted/The%20water%20cycle.html.md">📄 The water cycle, § The water cycle</a>' +
        '<span class="address">🌐 https://x.com/guide/</span>',
    );
    // A web Document read as it is (TXT) links to its copy, with its address too.
    expect(page).toContain(
      '<a href="../../docs/notes.txt">📄 notes</a><span class="address">🌐 https://x.com/guide/notes.txt</span>',
    );
  });

  it("words a refused item in the Language", async () => {
    await setLanguage(app, "zh");

    const response = await postSession(app, {
      name: "Water cycle",
      files: [],
      fetchedItems: [{ id: "0".repeat(64), name: "Gone.html" }],
    });

    expect(await response.json()).toEqual({ error: "Gone.html 已不在抓取过的网页里了。请重新查找网页。" });
  });
});
