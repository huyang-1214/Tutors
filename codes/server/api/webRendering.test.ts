import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFetchedPagesStore } from "../web/fetchedPages";
import type { FakeRenderedPage } from "../web/fakePageRenderer";
import type { FakePage } from "../web/fakeSiteFetcher";
import { crawlToEnd, createTestApp, postSession, readEvents, readView, type TestApp } from "./testApp";

// A Notion-like site whose pages are built by JavaScript: a plain fetch of any page gets the same shell, with no text
// and no links; the browser renders each page with its text, its sub-pages at the root path, a breadcrumb back to its
// parent, a file and a link to another site.
const shell: FakePage = {
  contentType: "text/html; charset=utf-8",
  body: `<html><head><title>Notion</title></head><body><div id="notion-app"></div><script src="/app.js"></script></body></html>`,
};
// A rendered page titled `title` with `count` words of text and these links.
const rendered = (title: string, links: string[] = [], count = 40): FakeRenderedPage => ({
  html:
    `<html><head><title>${title}</title></head><body><nav>${links.map((href) => `<a href="${href}">${href}</a>`).join(" ")}</nav>` +
    `<main><p>${Array.from({ length: count }, (_, i) => `${title.replace(/\W/g, "")}${i}`).join(" ")}</p></main></body></html>`,
});

const course = "https://n.site/Course-aaa";
const week1 = "https://n.site/Week-1-bbb";
const week2 = "https://n.site/Week-2-ccc";
const syllabus = "https://n.site/files/syllabus.pdf";

let app: TestApp;

beforeEach(async () => {
  app = await createTestApp();
  Object.assign(app.web.site.pages, {
    "https://n.site/robots.txt": { contentType: "text/plain", body: "" },
    [course]: shell,
    [week1]: shell,
    [week2]: shell,
    [syllabus]: { contentType: "application/pdf", body: "%PDF-1.4 syllabus" },
    "https://plain.site/robots.txt": { contentType: "text/plain", body: "" },
    "https://plain.site/guide/": {
      contentType: "text/html; charset=utf-8",
      body: `<html><body><main><p>${Array.from({ length: 40 }, (_, i) => `rain${i}`).join(" ")}</p></main></body></html>`,
    },
  } satisfies Record<string, FakePage>);
  Object.assign(app.browser.pages, {
    [course]: rendered("Course", ["/Week-1-bbb", "/Week-2-ccc", "https://other.site/Elsewhere", "/files/syllabus.pdf"]),
    [week1]: rendered("Week 1", ["/Course-aaa"]),
    [week2]: rendered("Week 2", ["/Course-aaa"]),
  } satisfies Record<string, FakeRenderedPage>);
});

afterEach(async () => {
  await app.cleanup();
});

const linked = { reach: "linked", clicks: 1 } as const;
const fetched = (): string[] => app.web.requests.map((request) => request.url);

describe("a crawl of pages built by JavaScript", () => {
  it("renders a page with nothing readable, then the rest of its site straight away, files fetched as before", async () => {
    const crawl = await crawlToEnd(app, course, linked);

    expect(crawl).toMatchObject({ state: "done", duplicates: 0, noBrowser: false });
    expect(crawl.items).toEqual([
      expect.objectContaining({ name: "Course.html", address: course, type: "html", words: 40, readable: true }),
      expect.objectContaining({ name: "Week 1.html", address: week1, words: 40, readable: true }),
      expect.objectContaining({ name: "Week 2.html", address: week2, words: 40, readable: true }),
      expect.objectContaining({ name: "syllabus.pdf", address: syllabus, type: "pdf", readable: true }),
    ]);
    expect(app.browser.renders).toEqual([course, week1, week2]);
    expect(fetched()).toEqual(["https://n.site/robots.txt", course, syllabus]);
    expect(fetched()).not.toContain("https://other.site/Elsewhere");
    expect(app.browser.browsersOpen).toBe(0);
  });

  it("leaves another site's crawl to plain fetches", async () => {
    await crawlToEnd(app, course, linked);
    const crawl = await crawlToEnd(app, "https://plain.site/guide/");
    expect(crawl.items).toEqual([expect.objectContaining({ address: "https://plain.site/guide/", readable: true })]);
    expect(app.browser.renders).not.toContain("https://plain.site/guide/");
  });

  it("keeps each rendered page as its finished HTML, in UTF-8, with its address and title", async () => {
    const crawl = await crawlToEnd(app, course, linked);
    const stored = await createFetchedPagesStore(app.folders.cacheDir).read(crawl.items[1].id);
    expect(stored?.page).toMatchObject({
      address: week1,
      finalAddress: week1,
      title: "Week 1",
      type: "html",
      contentType: "text/html; charset=utf-8",
    });
    expect(new TextDecoder().decode(stored?.bytes)).toBe((app.browser.pages[week1] as { html: string }).html);
  });

  it("lists pages whose shells are the same, each by its own text", async () => {
    app.browser.pages[week2] = rendered("Week 2", ["/Course-aaa"], 35);
    const crawl = await crawlToEnd(app, course, linked);
    expect(crawl.duplicates).toBe(0);
    expect(new Set(crawl.items.map((item: { id: string }) => item.id)).size).toBe(4);
  });

  it("lists a rendered page with the same text as another as a duplicate", async () => {
    app.browser.pages[week2] = {
      html: (app.browser.pages[week1] as { html: string }).html.replace("<nav>", "<nav x>"),
    };
    const crawl = await crawlToEnd(app, course, linked);
    expect(crawl.duplicates).toBe(1);
    expect(crawl.items.map((item: { address: string }) => item.address)).toEqual([course, week1, syllabus]);
  });

  it("marks an unchanged rendered page as already fetched, though its markup changed, rendering it again", async () => {
    const first = await crawlToEnd(app, course, linked);
    app.browser.pages[week1] = {
      html: (app.browser.pages[week1] as { html: string }).html.replace("<main>", '<main class="v2">'),
    };
    app.browser.pages[week2] = rendered("Week 2", ["/Course-aaa"], 45);
    app.restart();
    app.browser.renders.length = 0;

    const second = await crawlToEnd(app, course, linked);
    expect(app.browser.renders).toEqual([course, week1, week2]);
    const [, week1Again, week2Again] = second.items;
    expect(week1Again).toMatchObject({ id: first.items[1].id, alreadyFetched: true });
    expect(week2Again).toMatchObject({ alreadyFetched: false, words: 45 });
  });

  it("renders a page held from before with nothing readable, though the site says it hasn't changed", async () => {
    app.web.site.pages[course] = { ...shell, etag: '"shell-1"' };
    app.browser.unavailable = true;
    const first = await crawlToEnd(app, course, linked);
    expect(first.items).toEqual([expect.objectContaining({ address: course, words: 0, readable: false })]);
    app.browser.unavailable = false;
    app.web.requests.length = 0;

    const second = await crawlToEnd(app, course, linked);
    expect(app.web.requests.find((request) => request.url === course)?.validators).toEqual({ etag: '"shell-1"' });
    expect(second.items[0]).toMatchObject({ address: course, words: 40, readable: true, alreadyFetched: false });
    expect(app.browser.renders).toContain(course);
  });

  it("keeps a rendered page that still has fewer than 30 words as nothing readable", async () => {
    app.browser.pages[course] = rendered("Sign in", ["/Week-1-bbb"], 5);
    const crawl = await crawlToEnd(app, course, linked);
    expect(crawl.items[0]).toMatchObject({ name: "Sign in.html", words: 5, readable: false });
  });

  it("counts a rendered page once toward the limit", async () => {
    const crawl = await crawlToEnd(app, course, { ...linked, maxPages: 2 });
    expect(crawl).toMatchObject({ state: "stoppedAtLimit" });
    expect(crawl.items.map((item: { address: string }) => item.address)).toEqual([course, week1]);
  });

  it("lists a page the browser couldn't render, or whose navigation left the link's reach, with its problem", async () => {
    app.browser.pages[week1] = { problem: { kind: "timeout", seconds: 30 } };
    app.browser.pages[week2] = { ...(app.browser.pages[week2] as { html: string }), finalUrl: "https://other.site/x" };
    const crawl = await crawlToEnd(app, course, linked);
    expect(crawl.items.slice(1, 3)).toEqual([
      expect.objectContaining({ address: week1, id: null, problem: "It took longer than 30 seconds to load." }),
      expect.objectContaining({
        address: week2,
        id: null,
        problem: "It moved outside the link's reach, to https://other.site/x.",
      }),
    ]);
  });

  it("says so when no browser was found, keeping the page as fetched, with nothing readable", async () => {
    app.browser.unavailable = true;
    const crawl = await crawlToEnd(app, course, linked);
    expect(crawl).toMatchObject({ state: "done", noBrowser: true });
    expect(crawl.items).toEqual([expect.objectContaining({ name: "Notion.html", words: 0, readable: false })]);
    expect((await crawlToEnd(app, "https://plain.site/guide/")).noBrowser).toBe(false);
  });

  it("reports when it reads pages with the browser, and a cancel closes the browser", async () => {
    app.browser.pages[week2] = { hang: true };
    const response = await app.request("/api/crawls", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: course, ...linked }),
    });
    const { id } = await response.json();
    const events = readEvents(await app.request(`/api/crawls/${id}/events`));
    const views = [];
    for (let view = await events.next(); view.fetching !== week2; view = await events.next()) views.push(view);
    // The stream starts at the crawl as it stands, which on a slow machine may already be under way: what is seen is
    // the end of the whole run of views.
    const whole = [
      { found: 0, fetching: null, rendering: false },
      { found: 0, fetching: course, rendering: false },
      { found: 0, fetching: course, rendering: true },
      { found: 1, fetching: week1, rendering: true },
    ];
    const seen = views.map(({ found, fetching, rendering }) => ({ found, fetching, rendering }));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).toEqual(whole.slice(whole.length - seen.length));
    await vi.waitFor(() => expect(app.browser.browsersOpen).toBe(1));
    const cancelled = await (await app.request(`/api/crawls/${id}/cancel`, { method: "POST" })).json();
    expect(cancelled).toMatchObject({ state: "cancelled" });
    expect(app.browser.browsersOpen).toBe(0);
    await events.close();
  });
});

describe("a Session from rendered pages", () => {
  it("has their text as Documents", async () => {
    const crawl = await crawlToEnd(app, course, linked);
    const fetchedItems = crawl.items.slice(0, 2).map(({ id, name }: { id: string; name: string }) => ({ id, name }));
    await postSession(app, { name: "Course", files: [], webLinks: [{ address: course, ...linked }], fetchedItems });
    await app.whenIdle("Course");

    const { session } = await readView(app, "Course");
    expect(session.files.map(({ name, address }: { name: string; address: string }) => [name, address])).toEqual([
      ["Course.html", course],
      ["Week 1.html", week1],
    ]);
    const text = readFileSync(
      join(app.folders.sessionsFolder, "Course", "docs", "extracted", "Week 1.html.md"),
      "utf8",
    );
    expect(text.startsWith("# Week 1\n")).toBe(true);
    expect(text).toContain("Week139");
  });
});
