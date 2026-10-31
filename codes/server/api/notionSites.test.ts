import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFetchedPagesStore } from "../web/fetchedPages";
import type { FakeNotionPage } from "../web/fakeNotionPages";
import { crawlToEnd, createTestApp, postSession, readEvents, readView, type TestApp } from "./testApp";

// A public Notion site whose pages are read from Notion's page data: the course holds two weeks as sub-pages, week 1
// holds its notes, and the notes link back to the course; a plain fetch of any page would get Notion's shell.
const site = "https://course.notion.site";
const course = `${site}/Course-${"a".repeat(32)}`;
const week1 = `${site}/${"b".repeat(32)}`;
const week2 = `${site}/${"c".repeat(32)}`;
const notes = `${site}/${"d".repeat(32)}`;

// A page as read: titled `title`, with `count` words of text, holding these links.
const page = (title: string, links: string[] = [], count = 40): FakeNotionPage => ({
  html:
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1>` +
    `<p>${Array.from({ length: count }, (_, i) => `${title.replace(/\W/g, "")}${i}`).join(" ")}</p>` +
    `${links.map((href) => `<p><a href="${href}">${href}</a></p>`).join("")}</main></body></html>`,
  links,
});

let app: TestApp;

beforeEach(async () => {
  app = await createTestApp();
  app.web.site.pages[`${site}/robots.txt`] = { contentType: "text/plain", body: "" };
  Object.assign(app.notion.pages, {
    [course]: page("Course", [week1, week2]),
    [week1]: page("Week 1", [notes]),
    [week2]: page("Week 2"),
    [notes]: page("Notes", [course]),
  } satisfies Record<string, FakeNotionPage>);
});

afterEach(async () => {
  await app.cleanup();
});

const addresses = (crawl: { items: Array<{ address: string }> }): string[] => crawl.items.map(({ address }) => address);

describe("a crawl of a public Notion site", () => {
  it("reads its pages from Notion's page data, with no browser, sub-pages at 1 click", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    expect(crawl).toMatchObject({ state: "done", duplicates: 0, noBrowser: false });
    expect(crawl.items).toEqual([
      expect.objectContaining({ name: "Course.html", address: course, type: "html", words: 43, readable: true }),
      expect.objectContaining({ name: "Week 1.html", address: week1, words: 43, readable: true }),
      expect.objectContaining({ name: "Week 2.html", address: week2, words: 42, readable: true }),
    ]);
    expect(app.notion.reads).toEqual([course, week1, week2]);
    expect(app.browser.renders).toEqual([]);
    expect(app.web.requests.map(({ url }) => url)).toEqual([`${site}/robots.txt`]);
  });

  it("takes the sub-pages' sub-pages at 2 clicks, and the page they link back to once", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 2 });
    expect(addresses(crawl)).toEqual([course, week1, week2, notes]);
  });

  it("keeps each page as read, known by its main text, and already fetched when its text is unchanged", async () => {
    const first = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    const stored = await createFetchedPagesStore(app.folders.cacheDir).read(first.items[1].id);
    expect(stored?.page).toMatchObject({ address: week1, title: "Week 1", contentType: "text/html; charset=utf-8" });
    expect(new TextDecoder().decode(stored?.bytes)).toBe((app.notion.pages[week1] as { html: string }).html);

    const before = app.notion.pages[week1] as { html: string };
    app.notion.pages[week1] = { ...before, html: before.html.replace("<main>", '<main class="v2">') };
    const second = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    expect(second.items[1]).toMatchObject({ id: first.items[1].id, alreadyFetched: true });
  });

  it("reports reading without the browser", async () => {
    const response = await app.request("/api/crawls", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: course, reach: "linked", clicks: 1 }),
    });
    const { id } = await response.json();
    const events = readEvents(await app.request(`/api/crawls/${id}/events`));
    const views = [];
    for (let view = await events.next(); ; view = await events.next()) {
      views.push(view);
      if (view.state !== "running") break;
    }
    await events.close();
    const running = views.filter(({ state }) => state === "running");
    expect(running.length).toBeGreaterThan(0);
    expect(running.map(({ rendering }) => rendering)).toEqual(running.map(() => false));
  });

  it("renders the pages in the browser when Notion's page data has changed format", async () => {
    app.notion.pages[course] = { unsupported: true };
    app.browser.pages[course] = {
      html: `<html><head><title>Course</title></head><body><main><a href="${week1}">Week 1</a> ${"word ".repeat(40)}</main></body></html>`,
    };
    app.browser.pages[week1] = {
      html: `<html><head><title>Week 1</title></head><body>${"rain ".repeat(40)}</body></html>`,
    };
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    expect(crawl.items).toEqual([
      expect.objectContaining({ address: course, readable: true }),
      expect.objectContaining({ address: week1, readable: true }),
    ]);
    expect(app.notion.reads).toEqual([course]);
    expect(app.browser.renders).toEqual([course, week1]);
  });

  it("lists a page Notion keeps answering 429 with its problem, and carries on", async () => {
    app.notion.pages[week1] = { problem: { kind: "status", status: 429 }, retryAfter: "0" };
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    expect(crawl.items[1]).toMatchObject({ address: week1, id: null });
    expect(addresses(crawl)).toEqual([course, week1, week2]);
    expect(app.notion.reads).toEqual([course, week1, week1, week2]);
    expect(app.browser.renders).toEqual([]);
  });
});

describe("a Session from a Notion site's pages", () => {
  it("has their text as Documents", async () => {
    const crawl = await crawlToEnd(app, course, { reach: "linked", clicks: 1 });
    const fetchedItems = crawl.items.slice(0, 2).map(({ id, name }: { id: string; name: string }) => ({ id, name }));
    await postSession(app, {
      name: "Course",
      files: [],
      webLinks: [{ address: course, reach: "linked", clicks: 1 }],
      fetchedItems,
    });
    await app.whenIdle("Course");
    const { session } = await readView(app, "Course");
    expect(session.files.map(({ address }: { address: string }) => address)).toEqual([course, week1]);
    const text = readFileSync(
      join(app.folders.sessionsFolder, "Course", "docs", "extracted", "Week 1.html.md"),
      "utf8",
    );
    expect(text).toContain("Week139");
    expect(text).toContain(`[${notes}](${notes})`);
  });
});
