import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FakePage } from "../web/fakeSiteFetcher";
import { crawlToEnd, createTestApp, postSession, readView, type TestApp } from "./testApp";

const html = (body: string): FakePage => ({ contentType: "text/html; charset=utf-8", body: `<html>${body}</html>` });
// A page titled `title` with `count` words of text and these links.
const page = (title: string, links: string[] = [], count = 40): FakePage =>
  html(
    `<head><title>${title}</title></head><body>${links.map((href) => `<a href="${href}">${href}</a>`).join(" ")}` +
      `<main><p>${Array.from({ length: count }, (_, i) => `${title.replace(/\W/g, "")}${i}`).join(" ")}</p></main></body>`,
  );

// A Notion-like site: every page at the root path, a sub-page linking back to its parent (the breadcrumb), files at
// other paths, and a link to another site.
const course = "https://n.site/Course-aaa";
const notionSite: Record<string, FakePage> = {
  "https://n.site/robots.txt": { contentType: "text/plain", body: "" },
  [course]: page("Course", ["/Week-1-bbb", "/Week-2-ccc", "https://other.site/Elsewhere", "/files/syllabus.pdf"]),
  "https://n.site/Week-1-bbb": page("Week 1", ["/Course-aaa", "/Lesson-1-ddd", "/attachments/notes.pdf"]),
  "https://n.site/Week-2-ccc": page("Week 2", ["/Course-aaa", "/Lesson-2-eee"]),
  "https://n.site/Lesson-1-ddd": page("Lesson 1", ["/Course-aaa", "/Week-1-bbb", "/Deep-fff"]),
  "https://n.site/Lesson-2-eee": page("Lesson 2", ["/Course-aaa", "/Week-2-ccc"]),
  "https://n.site/Deep-fff": page("Deep", ["/Course-aaa"]),
  "https://n.site/files/syllabus.pdf": { contentType: "application/pdf", body: "%PDF-1.4 syllabus" },
  "https://n.site/attachments/notes.pdf": { contentType: "application/pdf", body: "%PDF-1.4 notes" },
  "https://other.site/robots.txt": { contentType: "text/plain", body: "" },
  "https://other.site/Elsewhere": page("Elsewhere"),
};

let app: TestApp;

beforeEach(async () => {
  app = await createTestApp();
  Object.assign(app.web.site.pages, notionSite);
});

afterEach(async () => {
  await app.cleanup();
});

const addressesOf = (crawl: { items: { address: string }[] }): string[] => crawl.items.map((item) => item.address);
const fetched = (): string[] => app.web.requests.map((request) => request.url);

describe("Linked from this page", () => {
  it("at 1 click takes the page and what it links to on its site, at any path", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    expect(crawl).toMatchObject({ state: "done", reach: "linked", clicks: 1 });
    expect(addressesOf(crawl)).toEqual([
      course,
      "https://n.site/Week-1-bbb",
      "https://n.site/Week-2-ccc",
      "https://n.site/files/syllabus.pdf",
    ]);
    expect(fetched().filter((url) => url.startsWith("https://other.site/"))).toEqual([]);
  });

  it("goes 2 clicks unless told, breadth-first, fetching a page 2 clicks away but not following its links", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked" });
    expect(crawl).toMatchObject({ state: "done", reach: "linked", clicks: 2, onlyStartPage: false });
    expect(addressesOf(crawl)).toEqual([
      course,
      "https://n.site/Week-1-bbb",
      "https://n.site/Week-2-ccc",
      "https://n.site/files/syllabus.pdf",
      "https://n.site/Lesson-1-ddd",
      "https://n.site/attachments/notes.pdf",
      "https://n.site/Lesson-2-eee",
    ]);
    expect(fetched()).not.toContain("https://n.site/Deep-fff");
    expect(fetched().filter((url) => url.startsWith("https://other.site/"))).toEqual([]);
  });

  it("at 3 clicks takes the sub-pages' sub-pages' links too, each page once however many link to it", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 3 });
    expect(addressesOf(crawl)).toEqual([
      course,
      "https://n.site/Week-1-bbb",
      "https://n.site/Week-2-ccc",
      "https://n.site/files/syllabus.pdf",
      "https://n.site/Lesson-1-ddd",
      "https://n.site/attachments/notes.pdf",
      "https://n.site/Lesson-2-eee",
      "https://n.site/Deep-fff",
    ]);
  });

  it("takes a parent a sub-page links back to (a breadcrumb), for the learner to untick", async () => {
    const crawl = await crawlToEnd(app, "https://n.site/Week-1-bbb", { reach: "linked", clicks: 1 });
    expect(addressesOf(crawl)).toEqual([
      "https://n.site/Week-1-bbb",
      course,
      "https://n.site/Lesson-1-ddd",
      "https://n.site/attachments/notes.pdf",
    ]);
  });

  it("is refused more than 3 clicks", async () => {
    const response = await app.request("/api/crawls", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: course, reach: "linked", clicks: 4 }),
    });
    expect(response.status).toBe(400);
  });

  it("ends a page that redirects to another site with its problem, and carries on", async () => {
    app.web.site.pages["https://n.site/Week-2-ccc"] = { status: 302, location: "https://other.site/Elsewhere" };
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    expect(crawl.items[2]).toMatchObject({
      address: "https://n.site/Week-2-ccc",
      id: null,
      problem: "It moved outside the link's reach, to https://other.site/Elsewhere.",
    });
    expect(crawl.items).toHaveLength(4);
    expect(fetched().filter((url) => url.startsWith("https://other.site/"))).toEqual([]);
  });
});

describe("a Session's Web links", () => {
  const ticked = (items: { id: string; name: string }[]) => items.map(({ id, name }) => ({ id, name }));

  it("keep each link's Reach, and Copy prefills them", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    const webLinks = [
      { address: course, reach: "linked", clicks: 1 },
      { address: "https://n.site/guide/", reach: "under" },
    ] as const;
    await postSession(app, { name: "Course", files: [], webLinks: [...webLinks], fetchedItems: ticked(crawl.items) });
    await app.whenIdle("Course");

    const { session } = await readView(app, "Course");
    expect(session.webLinks).toEqual(webLinks);
    const prefill = await (await app.request("/api/sessions/Course/copy-prefill")).json();
    expect(prefill.webLinks).toEqual(webLinks);
  });

  it("refuses more than 3 clicks", async () => {
    const response = await postSession(app, {
      name: "Course",
      files: [{ name: "notes.txt", content: "My own notes." }],
      webLinks: [{ address: course, reach: "linked", clicks: 4 }],
    });
    expect(response.status).toBe(400);
  });

  it("kept as plain addresses by a Session made before Reach read as Under this address", async () => {
    await postSession(app, {
      name: "Old",
      files: [{ name: "notes.txt", content: "My own notes." }],
      webLinks: [{ address: course, reach: "under" }],
    });
    await app.whenIdle("Old");
    const record = join(app.folders.sessionsFolder, "Old", "session.json");
    writeFileSync(record, JSON.stringify({ ...JSON.parse(readFileSync(record, "utf8")), webLinks: [course] }));
    app.restart();

    const prefill = await (await app.request("/api/sessions/Old/copy-prefill")).json();
    expect(prefill.webLinks).toEqual([{ address: course, reach: "under" }]);
  });
});

describe("Under this address", () => {
  it("stays the default, taking only pages under the link's folder", async () => {
    app.web.site.pages["https://n.site/guide/"] = page("Guide", ["intro.html", "/Course-aaa", "/files/syllabus.pdf"]);
    app.web.site.pages["https://n.site/guide/intro.html"] = page("Intro", ["../Week-1-bbb"]);
    const crawl = await crawlToEnd(app, "https://n.site/guide/");
    expect(crawl).toMatchObject({ state: "done", reach: "under", onlyStartPage: false });
    expect(crawl.clicks).toBeUndefined();
    expect(addressesOf(crawl)).toEqual(["https://n.site/guide/", "https://n.site/guide/intro.html"]);
  });

  it("says when it found only the start page, so the form can hint at Linked from this page", async () => {
    const crawl = await crawlToEnd(app, course);
    expect(crawl).toMatchObject({ state: "done", reach: "under", onlyStartPage: true });
    expect(addressesOf(crawl)).toEqual([course]);
  });

  it("says so for a start page with nothing readable too, but not for Linked from this page", async () => {
    app.web.site.pages["https://n.site/Shell-zzz"] = html(`<head><title>Notion</title></head><body></body>`);
    // No browser, so the shell is kept as fetched, with nothing readable.
    app.browser.unavailable = true;
    expect(await crawlToEnd(app, "https://n.site/Shell-zzz")).toMatchObject({ onlyStartPage: true });
    expect(await crawlToEnd(app, "https://n.site/Shell-zzz", { reach: "linked" })).toMatchObject({
      onlyStartPage: false,
    });
  });

  it("still says so when nothing else it found is readable, as a `?query` copy of the start page", async () => {
    const copy = `${course}?pvs=65`;
    app.web.site.pages[course] = page("Course", [copy, "/Course-aaa/Gone-yyy"]);
    app.web.site.pages[copy] = html(`<head><title>Notion</title></head><body></body>`);
    // The copy's render came back empty (a rate-limited site, say); the other page is gone.
    app.browser.pages[copy] = { html: `<html><head><title>Course</title></head><body><p>Loading</p></body></html>` };
    const crawl = await crawlToEnd(app, course);
    expect(crawl.items).toEqual([
      expect.objectContaining({ address: course, readable: true }),
      expect.objectContaining({ address: copy, readable: false }),
      expect.objectContaining({ address: "https://n.site/Course-aaa/Gone-yyy", id: null }),
    ]);
    expect(crawl).toMatchObject({ state: "done", onlyStartPage: true });
  });

  it("doesn't say so when the start page itself failed", async () => {
    const crawl = await crawlToEnd(app, "https://n.site/Gone-yyy");
    expect(crawl.items).toEqual([expect.objectContaining({ id: null, address: "https://n.site/Gone-yyy" })]);
    expect(crawl).toMatchObject({ state: "done", onlyStartPage: false });
  });
});
