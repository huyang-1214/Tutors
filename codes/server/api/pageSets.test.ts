import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FakePage } from "../web/fakeSiteFetcher";
import { crawlToEnd, createTestApp, gatedReply, postSession, readView, setLanguage, type TestApp } from "./testApp";

const html = (body: string): FakePage => ({ contentType: "text/html; charset=utf-8", body: `<html>${body}</html>` });
// A paragraph of `count` words.
const words = (count: number, word = "rain"): string =>
  `<p>${Array.from({ length: count }, (_, i) => `${word}${i}`).join(" ")}</p>`;

const link = "https://x.com/guide/";
const underLink = { address: link, reach: "under" } as const;

let app: TestApp;
// Where the learner keeps Page sets, here outside any Sessions folder.
let studyFolder: string;

beforeEach(async () => {
  app = await createTestApp();
  studyFolder = mkdtempSync(join(tmpdir(), "page-sets-"));
  Object.assign(app.web.site.pages, {
    "https://x.com/robots.txt": { contentType: "text/plain", body: "" },
    [link]: html(
      `<head><title>The water cycle</title></head><body><nav><a href="a.html">A</a> <a href="notes.txt">Notes</a></nav>
       <main>${words(40)}</main></body>`,
    ),
    "https://x.com/guide/a.html": html(`<head><title>Evaporation</title></head><body>${words(35, "sun")}</body>`),
    "https://x.com/guide/notes.txt": { contentType: "text/plain", body: "Notes on rain and snow." },
  } satisfies Record<string, FakePage>);
});

afterEach(async () => {
  await app.cleanup();
  rmSync(studyFolder, { recursive: true, force: true });
});

// What the form sends for the ticked items: each by its id, with the name and address it showed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- items are checked field by field
const ticked = (items: any[]) => items.map(({ id, name, address }) => ({ id, name, address }));

function savePageSet(body: unknown): Promise<Response> {
  return app.request("/api/page-sets/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- checked field by field
const readPageSet = (folder: string): any => JSON.parse(readFileSync(join(folder, "page-set.json"), "utf8"));

describe("saving found pages as a Page set", () => {
  it("writes each ticked page as fetched, its main text and an index, into a folder it creates", async () => {
    const crawl = await crawlToEnd(app, link);
    const [home, evaporation, notes] = crawl.items;
    const folder = join(studyFolder, "Water cycle");

    const response = await savePageSet({ folder, webLinks: [underLink], items: ticked([home, notes]) });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ folder, added: 2, replaced: 0, kept: 0 });
    expect(readdirSync(folder).sort()).toEqual(["page-set.json", "pages", "text"]);
    expect(readdirSync(join(folder, "pages")).sort()).toEqual(["The water cycle.html", "notes.txt"]);
    expect(readdirSync(join(folder, "text")).sort()).toEqual(["The water cycle.md", "notes.md"]);
    expect(readFileSync(join(folder, "pages", "The water cycle.html"), "utf8")).toBe(
      app.web.site.pages[link]!.body as string,
    );
    expect(readFileSync(join(folder, "text", "The water cycle.md"), "utf8")).toMatch(
      /^# The water cycle\n\nrain0 rain1/,
    );
    expect(readFileSync(join(folder, "text", "notes.md"), "utf8")).toBe("Notes on rain and snow.\n");

    const pageSet = readPageSet(folder);
    expect(pageSet.webLinks).toEqual([underLink]);
    expect(pageSet.pages).toEqual([
      {
        file: "pages/The water cycle.html",
        text: "text/The water cycle.md",
        address: link,
        title: "The water cycle",
        words: 40,
        type: "html",
        contentType: "text/html; charset=utf-8",
        id: home.id,
        savedOn: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      },
      {
        file: "pages/notes.txt",
        text: "text/notes.md",
        address: "https://x.com/guide/notes.txt",
        title: null,
        words: 5,
        type: "txt",
        contentType: "text/plain",
        id: notes.id,
        savedOn: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      },
    ]);
    expect(evaporation.id).not.toBeNull();
  });

  it("adds new pages, replaces changed ones keeping their file names, keeps the rest and merges the links", async () => {
    const folder = join(studyFolder, "Water cycle");
    const first = await crawlToEnd(app, link);
    const [home, evaporation] = first.items;
    await savePageSet({ folder, webLinks: [underLink], items: ticked([home, evaporation]) });
    const homeSaved = readPageSet(folder).pages[0];

    // The site changes a page, and another link has a page with a title already in the Page set.
    const other = "https://x.com/other/";
    const linkedOther = { address: other, reach: "linked", clicks: 1 } as const;
    Object.assign(app.web.site.pages, {
      "https://x.com/guide/a.html": html(
        `<head><title>Evaporation and condensation</title></head><body>${words(50, "fog")}</body>`,
      ),
      [other]: html(`<head><title>The water cycle</title></head><body>${words(45, "sea")}</body>`),
    });
    const again = await crawlToEnd(app, link);
    const [, changed, notes] = again.items;
    expect(changed.id).not.toBe(evaporation.id);
    const otherCrawl = await crawlToEnd(app, other, { reach: "linked", clicks: 1 });

    const response = await savePageSet({
      folder,
      webLinks: [{ address: link, reach: "linked", clicks: 2 }, linkedOther],
      items: ticked([again.items[0], changed, notes, otherCrawl.items[0]]),
    });

    expect(await response.json()).toEqual({ folder, added: 2, replaced: 1, kept: 1 });
    const pageSet = readPageSet(folder);
    expect(pageSet.webLinks).toEqual([{ address: link, reach: "linked", clicks: 2 }, linkedOther]);
    expect(
      pageSet.pages.map(({ file, text, title }: { file: string; text: string; title: string }) => [file, text, title]),
    ).toEqual([
      ["pages/The water cycle.html", "text/The water cycle.md", "The water cycle"],
      ["pages/Evaporation.html", "text/Evaporation.md", "Evaporation and condensation"],
      ["pages/notes.txt", "text/notes.md", null],
      ["pages/The water cycle (2).html", "text/The water cycle (2).md", "The water cycle"],
    ]);
    expect(pageSet.pages[0]).toEqual(homeSaved);
    expect(pageSet.pages[1]).toMatchObject({ id: changed.id, words: 50, address: "https://x.com/guide/a.html" });
    expect(readFileSync(join(folder, "pages", "Evaporation.html"), "utf8")).toContain("fog49");
    expect(readFileSync(join(folder, "text", "Evaporation.md"), "utf8")).toMatch(/^# Evaporation and condensation\n/);
    expect(readFileSync(join(folder, "text", "The water cycle (2).md"), "utf8")).toContain("sea0");
    expect(readdirSync(join(folder, "pages"))).toHaveLength(4);
  });

  it("saves into a folder inside the Sessions folder, beside the Sessions", async () => {
    const crawl = await crawlToEnd(app, link);
    const folder = join(app.folders.sessionsFolder, "weblinks2");

    const response = await savePageSet({ folder, webLinks: [underLink], items: ticked([crawl.items[0]]) });

    expect(await response.json()).toEqual({ folder, added: 1, replaced: 0, kept: 0 });
    expect(readdirSync(join(folder, "pages"))).toEqual(["The water cycle.html"]);
  });
});

describe("a Page set in the open Sessions folder", () => {
  it("is neither listed as a Session nor as damaged, and a new Session can't take its name", async () => {
    const crawl = await crawlToEnd(app, link);
    const sessions = app.folders.sessionsFolder;
    for (const name of ["weblinks2", "a+b"]) {
      await savePageSet({ folder: join(sessions, name), webLinks: [underLink], items: ticked([crawl.items[0]]) });
    }
    await postSession(app, { name: "Rain", files: [{ name: "rain.txt", content: "Rain falls from clouds." }] });
    await app.whenIdle("Rain");

    const home = await (await app.request("/api/sessions")).json();
    const taken = await postSession(app, { name: "WebLinks2", files: [{ name: "rain.txt", content: "Rain." }] });

    expect(home.sessions.map(({ id }: { id: string }) => id)).toEqual(["Rain"]);
    expect(home.damagedFolders).toEqual([]);
    expect([...home.takenNames].sort()).toEqual(["Rain", "a+b", "weblinks2"]);
    expect(taken.status).toBe(400);
    expect(await taken.json()).toEqual({ error: "A Session called “weblinks2” already exists in this folder." });
  });
});

describe("refusing to save a Page set", () => {
  // Saves the start page into the folder as typed; answers the response.
  const saveStartPage = async (folder: string): Promise<Response> => {
    const crawl = await crawlToEnd(app, link);
    return savePageSet({ folder, webLinks: [underLink], items: ticked([crawl.items[0]]) });
  };

  it.each([
    [
      "a folder holding other files",
      (folder: string) => writeFileSync(join(folder, "thesis.docx"), "x"),
      (folder: string) =>
        `${folder} holds other files and isn't a Page set. Choose an empty folder, or a Page set to add to.`,
    ],
    [
      "a folder whose page-set.json can't be read",
      (folder: string) => writeFileSync(join(folder, "page-set.json"), "{"),
      (folder: string) => `The page-set.json in ${folder} can't be read, so nothing was saved.`,
    ],
    [
      "a Page set listing the start page at a file outside its folder",
      (folder: string) =>
        writeFileSync(
          join(folder, "page-set.json"),
          JSON.stringify({
            version: 1,
            webLinks: [],
            pages: [
              {
                file: "pages/..\\..\\outside.html",
                text: null,
                address: link,
                title: null,
                words: 1,
                type: "html",
                contentType: "text/html",
                id: "0".repeat(64),
                savedOn: "2026-10-31T10:00:00.000Z",
              },
            ],
          }),
        ),
      (folder: string) => `The page-set.json in ${folder} can't be read, so nothing was saved.`,
    ],
  ])("refuses %s, writing nothing", async (_, prepare, refusal) => {
    const folder = join(studyFolder, "Mine");
    mkdirSync(folder);
    prepare(folder);
    const before = readdirSync(folder);

    const response = await saveStartPage(folder);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: refusal(folder) });
    expect(readdirSync(folder)).toEqual(before);
  });

  it("refuses a path that isn't a full one, a file, and a Sessions folder itself", async () => {
    writeFileSync(join(studyFolder, "notes.txt"), "x");

    for (const [folder, error] of [
      ["Water cycle", "Give the folder's full path, e.g. D:\\Study\\Databricks"],
      [join(studyFolder, "notes.txt"), `${join(studyFolder, "notes.txt")} is a file, not a folder.`],
      [
        app.folders.sessionsFolder,
        `${app.folders.sessionsFolder} is a Sessions folder, which holds only Sessions. Choose a folder inside it, or another folder.`,
      ],
    ]) {
      const response = await saveStartPage(folder!);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error });
    }
    expect(readdirSync(app.folders.sessionsFolder)).toEqual([]);
  });

  it("refuses a folder inside a Session's folder, however deep, writing nothing", async () => {
    await postSession(app, { name: "Rain", files: [{ name: "rain.txt", content: "Rain falls from clouds." }] });
    await app.whenIdle("Rain");
    const session = join(app.folders.sessionsFolder, "Rain");
    const before = readdirSync(session).sort();

    for (const folder of [session, join(session, "Pages"), join(session, "docs", "more", "Pages")]) {
      const response = await saveStartPage(folder);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: `${folder} is inside the Session folder ${session}. Choose a folder outside it.`,
      });
    }
    expect(readdirSync(session).sort()).toEqual(before);
  });

  it("refuses a Sessions folder and a folder inside a Session's folder in Chinese", async () => {
    await postSession(app, { name: "Rain", files: [{ name: "rain.txt", content: "Rain falls from clouds." }] });
    await app.whenIdle("Rain");
    await setLanguage(app, "zh");
    const sessions = app.folders.sessionsFolder;
    const inSession = join(sessions, "Rain", "Pages");

    const refusals = [await saveStartPage(sessions), await saveStartPage(inSession)];

    expect(await Promise.all(refusals.map((response) => response.json()))).toEqual([
      { error: `${sessions} 是会话文件夹，只存放会话。请选择它里面的一个文件夹，或另一个文件夹。` },
      { error: `${inSession} 在会话文件夹 ${join(sessions, "Rain")} 里面。请选择它之外的文件夹。` },
    ]);
  });

  it("refuses in Chinese when the Language is Chinese", async () => {
    await setLanguage(app, "zh");
    const folder = join(studyFolder, "Mine");
    mkdirSync(folder);
    writeFileSync(join(folder, "thesis.docx"), "x");

    const response = await saveStartPage(folder);

    expect(await response.json()).toEqual({
      error: `${folder} 里有其他文件，不是网页集。请选择一个空文件夹，或要添加到的网页集。`,
    });
  });
});

describe("saving a Page set while Claude is working", () => {
  it("saves at once and fetches nothing", async () => {
    const crawl = await crawlToEnd(app, link);
    const gate = gatedReply({ summary: "Rain falls.", ideas: [], glossary: [] });
    app.setReply("brief", gate.reply);
    await postSession(app, { name: "Rain", files: [{ name: "rain.txt", content: "Rain falls from clouds." }] });
    await gate.reached;
    const fetched = app.web.requests.length;

    const response = await savePageSet({
      folder: join(studyFolder, "Water cycle"),
      webLinks: [underLink],
      items: ticked(crawl.items),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ added: 3 });
    expect(app.web.requests).toHaveLength(fetched);
    gate.release();
    await app.whenIdle("Rain");
  });
});

describe("choosing and opening a Page set's folder", () => {
  it("opens the Windows folder picker, asking for a folder for the Page set in the Language", async () => {
    app.folderPicker.next = "D:\\Study\\Databricks";

    const response = await app.request("/api/page-sets/browse", { method: "POST" });

    expect(await response.json()).toEqual({ folder: "D:\\Study\\Databricks" });
    await setLanguage(app, "zh");
    await app.request("/api/page-sets/browse", { method: "POST" });
    expect(app.folderPicker.descriptions).toEqual(["Choose a folder for the Page set", "选择网页集的文件夹"]);
  });

  it("opens a saved Page set's folder in Explorer, and nothing that isn't a Page set", async () => {
    const crawl = await crawlToEnd(app, link);
    const folder = join(studyFolder, "Water cycle");
    await savePageSet({ folder, webLinks: [underLink], items: ticked([crawl.items[0]]) });
    const reveal = (path: string) =>
      app.request("/api/page-sets/reveal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ folder: path }),
      });

    expect((await reveal(folder)).status).toBe(204);
    expect(app.folderOpener.opened).toEqual([folder]);

    const refused = await reveal(join(folder, "pages", "The water cycle.html"));
    expect(refused.status).toBe(400);
    expect((await reveal(studyFolder)).status).toBe(400);
    expect(app.folderOpener.opened).toEqual([folder]);
  });
});

function openPageSet(folder: string): Promise<Response> {
  return app.request("/api/page-sets/open", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ folder }),
  });
}

describe("opening a Page set", () => {
  it("lists its pages with their addresses and its Web links, fetching nothing", async () => {
    const crawl = await crawlToEnd(app, link);
    const [home, , notes] = crawl.items;
    const folder = join(studyFolder, "Water cycle");
    await savePageSet({ folder, webLinks: [underLink], items: ticked([home, notes]) });
    const fetched = app.web.requests.length;

    const response = await openPageSet(folder);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      folder,
      webLinks: [underLink],
      items: [
        {
          id: home.id,
          name: "The water cycle.html",
          address: link,
          type: "html",
          words: 40,
          readable: true,
          alreadyFetched: false,
        },
        {
          id: notes.id,
          name: "notes.txt",
          address: "https://x.com/guide/notes.txt",
          type: "txt",
          words: 5,
          readable: true,
          alreadyFetched: false,
        },
      ],
    });
    expect(app.web.requests).toHaveLength(fetched);
  });

  it("lists a page whose file is gone as missing, unticked, and takes a file edited by hand as it is now", async () => {
    const crawl = await crawlToEnd(app, link);
    const [home, evaporation, notes] = crawl.items;
    const folder = join(studyFolder, "Water cycle");
    await savePageSet({ folder, webLinks: [underLink], items: ticked([home, evaporation, notes]) });
    rmSync(join(folder, "pages", "notes.txt"));
    const edited = `<html><head><title>Evaporation, my notes</title></head><body>${words(60, "mist")}</body></html>`;
    writeFileSync(join(folder, "pages", "Evaporation.html"), edited);

    const { items } = await (await openPageSet(folder)).json();

    expect(items[1]).toEqual({
      id: createHash("sha256").update(edited).digest("hex"),
      name: "Evaporation.html",
      address: "https://x.com/guide/a.html",
      type: "html",
      words: 60,
      readable: true,
      alreadyFetched: false,
    });
    expect(items[2]).toEqual({
      id: null,
      name: "notes.txt",
      address: "https://x.com/guide/notes.txt",
      type: "txt",
      words: null,
      readable: false,
      problem: "Missing from the Page set.",
      alreadyFetched: false,
    });
  });

  it("keeps a page rendered in the browser under the id a crawl gives it, while its file is as saved", async () => {
    const notion = "https://n.site/Course-aaa";
    app.web.site.pages["https://n.site/robots.txt"] = { contentType: "text/plain", body: "" };
    app.web.site.pages[notion] = html(`<head><title>Notion</title></head><body><div id="app"></div></body>`);
    app.browser.pages[notion] = {
      html: `<html><head><title>Course</title></head><body>${words(45, "delta")}</body></html>`,
    };
    const crawl = await crawlToEnd(app, notion);
    const folder = join(studyFolder, "Course");
    await savePageSet({ folder, webLinks: [{ address: notion, reach: "under" }], items: ticked(crawl.items) });
    rmSync(join(app.folders.cacheDir, "fetched"), { recursive: true, force: true });
    const saved = readFileSync(join(folder, "pages", "Course.html"));

    const { items } = await (await openPageSet(folder)).json();

    expect(items).toEqual([expect.objectContaining({ id: crawl.items[0].id, name: "Course.html", words: 45 })]);
    expect(items[0].id).not.toBe(createHash("sha256").update(saved).digest("hex"));
    // Opening put the page where a crawl looks for it: rendering it again finds it already fetched.
    expect((await crawlToEnd(app, notion)).items[0]).toMatchObject({ id: items[0].id, alreadyFetched: true });
  });

  it("refuses a folder that isn't a Page set, or whose page-set.json can't be read, in the Language", async () => {
    const empty = join(studyFolder, "Empty");
    mkdirSync(empty);
    const damaged = join(studyFolder, "Damaged");
    mkdirSync(damaged);
    writeFileSync(join(damaged, "page-set.json"), "{");

    for (const folder of [empty, damaged, join(studyFolder, "Nowhere"), "Water cycle"]) {
      const response = await openPageSet(folder);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "This folder isn't a Page set." });
    }
    await setLanguage(app, "zh");
    expect(await (await openPageSet(empty)).json()).toEqual({ error: "这个文件夹不是网页集。" });
  });
});

describe("a Session from a Page set", () => {
  it("is made from its ticked pages without fetching, keeps their addresses, and Copy finds its links again", async () => {
    const linked = { address: link, reach: "linked", clicks: 1 } as const;
    const crawl = await crawlToEnd(app, link, { reach: "linked", clicks: 1 });
    const folder = join(studyFolder, "Water cycle");
    await savePageSet({ folder, webLinks: [linked], items: ticked(crawl.items) });
    // As on another computer: the fetched pages are gone.
    rmSync(join(app.folders.cacheDir, "fetched"), { recursive: true, force: true });
    const fetched = app.web.requests.length;

    const opened = await (await openPageSet(folder)).json();
    const [home, evaporation] = opened.items;
    const response = await postSession(app, {
      name: "From the Page set",
      files: [],
      webLinks: opened.webLinks,
      fetchedItems: ticked([home, evaporation]),
    });
    await app.whenIdle("From the Page set");

    expect(response.status).toBe(201);
    expect(app.web.requests).toHaveLength(fetched);
    const { session } = await readView(app, "From the Page set");
    expect(session.files.map(({ name, address }: { name: string; address: string }) => [name, address])).toEqual([
      ["The water cycle.html", link],
      ["Evaporation.html", "https://x.com/guide/a.html"],
    ]);
    const prefill = await (await app.request("/api/sessions/From%20the%20Page%20set/copy-prefill")).json();
    expect(prefill.webLinks).toEqual([linked]);
  });
});

describe("a page found at one address after its content was found at another", () => {
  // The guide's Evaporation page, mirrored word for word at another address.
  const mirror = "https://x.com/mirror/";
  const mirrored = "https://x.com/mirror/a.html";
  beforeEach(() => {
    Object.assign(app.web.site.pages, {
      [mirror]: html(`<head><title>Mirror</title></head><body><a href="a.html">A</a>${words(40, "copy")}</body>`),
      [mirrored]: app.web.site.pages["https://x.com/guide/a.html"]!,
    });
  });
  // The mirror crawled first, so the fetched-pages store first saw the page's content there; then the guide.
  const evaporationFromTheGuide = async () => {
    await crawlToEnd(app, mirror);
    const crawl = await crawlToEnd(app, link);
    const evaporation = crawl.items[1];
    expect(evaporation).toMatchObject({ address: "https://x.com/guide/a.html", alreadyFetched: true });
    return evaporation;
  };

  it("becomes a Document with the address it was found at", async () => {
    const evaporation = await evaporationFromTheGuide();

    await postSession(app, { name: "Rain", files: [], fetchedItems: ticked([evaporation]) });

    const { session } = await readView(app, "Rain");
    expect(session.files[0].address).toBe("https://x.com/guide/a.html");
  });

  it("is saved to a Page set under the address it was found at, and opened and made a Document under it", async () => {
    const evaporation = await evaporationFromTheGuide();
    const folder = join(studyFolder, "Water cycle");

    await savePageSet({ folder, webLinks: [underLink], items: ticked([evaporation]) });
    expect(readPageSet(folder).pages[0].address).toBe("https://x.com/guide/a.html");

    // As on another computer, where the mirror was crawled first.
    rmSync(join(app.folders.cacheDir, "fetched"), { recursive: true, force: true });
    rmSync(join(app.folders.cacheDir, "fetched-found-at"), { recursive: true, force: true });
    await crawlToEnd(app, mirror);
    const opened = await (await openPageSet(folder)).json();
    expect(opened.items[0]).toMatchObject({ id: evaporation.id, address: "https://x.com/guide/a.html" });
    await postSession(app, { name: "Rain", files: [], fetchedItems: ticked(opened.items) });

    const { session } = await readView(app, "Rain");
    expect(session.files[0].address).toBe("https://x.com/guide/a.html");
  });

  it("replaces its page in a Page set when it changed, whichever address had the new content first", async () => {
    const folder = join(studyFolder, "Water cycle");
    const first = await crawlToEnd(app, link);
    await savePageSet({ folder, webLinks: [underLink], items: ticked(first.items) });
    const changed = html(`<head><title>Evaporation</title></head><body>${words(50, "fog")}</body>`);
    Object.assign(app.web.site.pages, { "https://x.com/guide/a.html": changed, [mirrored]: changed });
    await crawlToEnd(app, mirror);
    const again = await crawlToEnd(app, link);

    const response = await savePageSet({ folder, webLinks: [underLink], items: ticked(again.items) });

    expect(await response.json()).toEqual({ folder, added: 0, replaced: 1, kept: 2 });
    expect(readPageSet(folder).pages[1]).toMatchObject({ address: "https://x.com/guide/a.html", words: 50 });
  });

  it("never takes an address from the request that its content wasn't found at", async () => {
    const evaporation = await evaporationFromTheGuide();
    const elsewhere = { ...evaporation, address: "https://evil.example/a.html" };

    await postSession(app, { name: "Rain", files: [], fetchedItems: ticked([elsewhere]) });
    await savePageSet({ folder: join(studyFolder, "Rain"), webLinks: [], items: ticked([elsewhere]) });

    const { session } = await readView(app, "Rain");
    expect(session.files[0].address).toBe(mirrored);
    expect(readPageSet(join(studyFolder, "Rain")).pages[0].address).toBe(mirrored);
  });
});
