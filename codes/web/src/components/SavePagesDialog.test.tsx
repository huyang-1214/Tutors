// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrawlEnd, CrawlView, FoundItem } from "../../../shared/schemas";
import { FakeEventSource } from "../fakeEventSource";
import { renderInChinese } from "../renderInChinese";
import { SavePagesDialog } from "./SavePagesDialog";

// The "Save pages from a link" dialog, as the Welcome page and the new-Session form open it: its link row finds a
// link's pages, and its Save panel saves the ticked ones to a folder as a Page set.
const guide = "https://example.com/guide/";
const underGuide = { address: guide, reach: "under" } as const;
const page = (n: number, item: Partial<FoundItem> = {}): FoundItem => ({
  id: String(n).repeat(64),
  name: `Page ${n}.html`,
  address: `${guide}page-${n}.html`,
  type: "html",
  words: 1000,
  readable: true,
  alreadyFetched: false,
  ...item,
});
const running = (url = guide, found = 0, fetching: string | null = null, rendering = false): CrawlView => ({
  id: `crawl ${url}`,
  url,
  maxPages: 50,
  reach: "under",
  state: "running",
  found,
  fetching,
  rendering,
});
const ended = (state: CrawlEnd, items: FoundItem[], url = guide, duplicates = 0): CrawlView => ({
  id: `crawl ${url}`,
  url,
  maxPages: 50,
  reach: "under",
  state,
  items,
  duplicates,
  onlyStartPage: false,
  noBrowser: false,
});
// A Linked-from-this-page crawl ended with these items.
const linkedEnded = (items: FoundItem[], clicks: number, url = guide): CrawlView =>
  ({ ...ended("done", items, url), reach: "linked", clicks }) as CrawlView;

// Every request the dialog makes, and the answers: a started crawl runs, a cancel answers `cancelled`; the folder
// picker answers `browsed`, saving a Page set `saveAnswer`, opening its folder nothing.
const requests: { path: string; body: unknown }[] = [];
let cancelled: CrawlView = ended("cancelled", []);
let browsed: string | null = null;
const savedAll = (body: { folder: string; items: unknown[] }) =>
  Response.json({ folder: body.folder, added: body.items.length, replaced: 0, kept: 0 });
let saveAnswer: (body: { folder: string; items: unknown[] }) => Response = savedAll;
const pathOf = (path: string) => requests.filter((request) => request.path === path);

beforeEach(() => {
  requests.length = 0;
  localStorage.clear();
  FakeEventSource.opened = [];
  browsed = null;
  saveAnswer = savedAll;
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      requests.push({ path, body });
      if (path === "/api/crawls") return Response.json(running((body as { url: string }).url), { status: 201 });
      if (path.endsWith("/cancel")) return Response.json(cancelled);
      if (path === "/api/page-sets/browse") return Response.json({ folder: browsed });
      if (path === "/api/page-sets/save") return saveAnswer(body as { folder: string; items: unknown[] });
      if (path === "/api/page-sets/reveal") return new Response(null, { status: 204 });
      return new Promise(() => {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDialog() {
  const user = userEvent.setup();
  render(<SavePagesDialog onClose={() => {}} />);
  const find = async (link: string, maxPages?: string) => {
    await user.type(screen.getByLabelText("Web link"), link);
    if (maxPages !== undefined) {
      await user.clear(screen.getByLabelText("Most pages to find"));
      await user.type(screen.getByLabelText("Most pages to find"), maxPages);
    }
    await user.click(screen.getByRole("button", { name: "Find pages" }));
  };
  const stream = () => FakeEventSource.opened.at(-1)!;
  return { user, find, stream };
}
const ticks = () =>
  (screen.queryAllByRole("checkbox") as HTMLInputElement[]).map((box) => [
    box.closest("label")!.textContent,
    box.checked,
    box.disabled,
  ]);
const saveButton = () => screen.getByRole("button", { name: "💾 Save to a folder…" }) as HTMLButtonElement;

describe("finding a link's pages in the dialog", () => {
  it("finds a link's pages with progress, then lists them with tick boxes, words and whether already fetched", async () => {
    const { find, stream } = renderDialog();
    expect(screen.getByText("🌐 Add pages from a link:")).toBeTruthy();
    expect((screen.getByLabelText("Most pages to find") as HTMLInputElement).value).toBe("50");

    await find(guide);
    expect(requests).toEqual([{ path: "/api/crawls", body: { url: guide, maxPages: 50, reach: "under" } }]);
    expect(stream().url).toBe("/api/crawls/crawl%20https%3A%2F%2Fexample.com%2Fguide%2F/events");
    stream().emit(running(guide, 2, `${guide}page-2.html`));
    expect(screen.getByText(`⏳ Found 2 pages… ${guide}page-2.html`)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    stream().emit(
      ended("done", [
        page(1, { name: "The water cycle.html", words: 1200, alreadyFetched: true }),
        page(2, { name: "rain.pdf", type: "pdf", words: null }),
        page(3, { name: "Sign in.html", words: 4, readable: false }),
        page(4, {
          id: null,
          name: "gone.html",
          words: null,
          readable: false,
          problem: "The site answered with HTTP status 404.",
        }),
      ]),
    );

    expect(stream().readyState).toBe(FakeEventSource.CLOSED);
    expect(screen.queryByText(/^⏳ Found/)).toBeNull();
    expect(ticks()).toEqual([
      ["🌐 The water cycle.html", true, false],
      ["🌐 rain.pdf", true, false],
      ["🌐 Sign in.html", false, false],
      ["🌐 gone.html", false, true],
    ]);
    expect(screen.getByText("1,200 words")).toBeTruthy();
    expect(screen.getByText("✓ already fetched")).toBeTruthy();
    expect(screen.getAllByText("newly fetched")).toHaveLength(2);
    expect(screen.getByText(`${guide}page-1.html`)).toBeTruthy();
    expect(screen.getByText("Nothing readable here; it may need a login or JavaScript.")).toBeTruthy();
    expect(screen.getByText("The site answered with HTTP status 404.")).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it.each([
    ["example.com/guide/", "50", "This isn't a web address."],
    ["ftp://example.com/guide/", "50", "Only http:// and https:// addresses can be fetched."],
    [guide, "201", "The page limit is a whole number from 1 to 200."],
    [guide, "0", "The page limit is a whole number from 1 to 200."],
  ])("explains what is wrong with %j (at most %s pages) before crawling", async (link, maxPages, problem) => {
    const { find } = renderDialog();

    await find(link, maxPages);

    expect(screen.getByText(problem)).toBeTruthy();
    expect(requests).toEqual([]);
  });

  it("shows the server's refusal: a site that asks not to be crawled", async () => {
    const { find, stream } = renderDialog();
    const refusal =
      "This site asks not to be crawled. To study its pages, save them from your browser (Ctrl+S) and drop the files in.";

    await find(guide);
    stream().emit({ ...running(), state: "refused", refusal } as CrawlView);

    expect(screen.getByText(refusal)).toBeTruthy();
    expect(ticks()).toEqual([]);
  });

  it("cancels a crawl, keeping the pages found so far", async () => {
    const { user, find } = renderDialog();
    cancelled = ended("cancelled", [page(1)]);

    await find(guide);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(requests.at(-1)?.path).toBe("/api/crawls/crawl%20https%3A%2F%2Fexample.com%2Fguide%2F/cancel");
    expect(await screen.findByText("cancelled; the pages found by then are kept")).toBeTruthy();
    expect(ticks()).toEqual([["🌐 Page 1.html", true, false]]);
  });

  it("takes several links one after another, says where a crawl stopped at the limit, and removes a link's pages", async () => {
    const { user, find, stream } = renderDialog();
    const other = "https://example.org/notes";

    await find(guide, "4");
    expect(requests[0]?.body).toEqual({ url: guide, maxPages: 4, reach: "under" });
    const gone = page(9, {
      id: null,
      readable: false,
      words: null,
      problem: "The site answered with HTTP status 404.",
    });
    stream().emit({ ...ended("stoppedAtLimit", [page(1), page(2), gone], guide, 1), maxPages: 4 } as CrawlView);
    // Every page checked counts towards the limit: those listed, those the same as another, and those that failed.
    expect(screen.getByText("Stopped after checking 4 pages: 2 listed, 1 the same as another, 1 failed")).toBeTruthy();
    expect(screen.getByText("Pages under https://example.com/guide/")).toBeTruthy();
    expect((screen.getByLabelText("Web link") as HTMLInputElement).value).toBe("");

    await find(other);
    stream().emit(ended("done", [page(3, { address: `${other}/page-3.html` })], other));
    expect(screen.getByText("Pages under https://example.org/notes/")).toBeTruthy();
    expect(ticks().map(([name]) => name)).toEqual([
      "🌐 Page 1.html",
      "🌐 Page 2.html",
      "🌐 Page 9.html",
      "🌐 Page 3.html",
    ]);

    await user.click(screen.getAllByRole("button", { name: "remove" })[0]!);
    expect(ticks().map(([name]) => name)).toEqual(["🌐 Page 3.html"]);
    await user.click(screen.getByRole("button", { name: "remove" }));
    expect(ticks()).toEqual([]);
    expect(saveButton().disabled).toBe(true);
  });

  it("offers each link's Reach: Under this address by default, or Linked from this page within 1–3 clicks", async () => {
    const { user, find, stream } = renderDialog();
    const reach = screen.getByLabelText("Reach") as HTMLSelectElement;
    expect(reach.value).toBe("under");
    expect([...reach.options].map((option) => option.text)).toEqual(["Under this address", "Linked from this page"]);
    expect(screen.queryByLabelText("Clicks away")).toBeNull();

    await user.selectOptions(reach, "linked");
    const clicks = screen.getByLabelText("Clicks away") as HTMLSelectElement;
    expect(clicks.value).toBe("2");
    expect([...clicks.options].map((option) => option.text)).toEqual(["1", "2", "3"]);
    expect(screen.getByText("clicks")).toBeTruthy();
    await user.selectOptions(clicks, "3");
    await find(guide);
    expect(requests).toEqual([{ path: "/api/crawls", body: { url: guide, maxPages: 50, reach: "linked", clicks: 3 } }]);

    stream().emit(linkedEnded([page(1), page(2)], 3));
    expect(screen.getByText("Pages linked from https://example.com/guide/ (3 clicks)")).toBeTruthy();
    await user.click(saveButton());
    await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Study\\Guide");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(pathOf("/api/page-sets/save").map(({ body }) => (body as { webLinks: unknown }).webLinks)).toEqual([
      [{ address: guide, reach: "linked", clicks: 3 }],
    ]);
  });

  it("opens filled with a link and its Reach when given one", async () => {
    const user = userEvent.setup();
    render(<SavePagesDialog link={{ address: guide, reach: "linked", clicks: 1 }} onClose={() => {}} />);

    expect((screen.getByLabelText("Web link") as HTMLInputElement).value).toBe(guide);
    expect((screen.getByLabelText("Reach") as HTMLSelectElement).value).toBe("linked");
    expect((screen.getByLabelText("Clicks away") as HTMLSelectElement).value).toBe("1");
    expect(requests).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Find pages" }));
    expect(requests).toEqual([{ path: "/api/crawls", body: { url: guide, maxPages: 50, reach: "linked", clicks: 1 } }]);
  });

  it("keeps the given link's own Reach as its address is changed", async () => {
    const user = userEvent.setup();
    const notes = "https://example.com/notes";
    render(<SavePagesDialog link={{ address: notes, reach: "under" }} onClose={() => {}} />);

    await user.type(screen.getByLabelText("Web link"), "/rain");
    expect((screen.getByLabelText("Reach") as HTMLSelectElement).value).toBe("under");
    await user.click(screen.getByRole("button", { name: "Find pages" }));
    expect(requests).toEqual([{ path: "/api/crawls", body: { url: `${notes}/rain`, maxPages: 50, reach: "under" } }]);
  });

  it("switches Reach to suit the address as it is typed: Linked from this page for a Notion page or a page, Under this address for a folder", async () => {
    const { user, find } = renderDialog();
    const address = screen.getByLabelText("Web link");
    const reach = () => (screen.getByLabelText("Reach") as HTMLSelectElement).value;

    await user.type(address, "https://x.notion.site/Page-0123456789abcdef");
    expect(reach()).toBe("linked");
    expect((screen.getByLabelText("Clicks away") as HTMLSelectElement).value).toBe("2");
    await user.clear(address);
    await user.type(address, "https://example.com/docs/");
    expect(reach()).toBe("under");
    await user.clear(address);
    await user.type(address, "https://example.com/guide/intro.html");
    expect(reach()).toBe("linked");
    await user.clear(address);
    await find("https://example.com/docs");

    expect(requests).toEqual([
      { path: "/api/crawls", body: { url: "https://example.com/docs", maxPages: 50, reach: "linked", clicks: 2 } },
    ]);
  });

  it("keeps a Reach picked by hand while the link is typed, and follows the address again for the next link", async () => {
    const { user, find, stream } = renderDialog();
    const address = screen.getByLabelText("Web link");
    const reach = () => (screen.getByLabelText("Reach") as HTMLSelectElement).value;

    await user.type(address, "https://example.com/docs");
    await user.selectOptions(screen.getByLabelText("Reach"), "under");
    await user.type(address, "/intro");
    expect(reach()).toBe("under");
    await user.click(screen.getByRole("button", { name: "Find pages" }));
    expect(requests).toEqual([
      { path: "/api/crawls", body: { url: "https://example.com/docs/intro", maxPages: 50, reach: "under" } },
    ]);

    stream().emit(ended("done", [page(1)], "https://example.com/docs/intro"));
    await find("https://example.com/notes");
    expect(requests.at(-1)?.body).toEqual({
      url: "https://example.com/notes",
      maxPages: 50,
      reach: "linked",
      clicks: 2,
    });
  });

  it("says one click as one", async () => {
    const { user, find, stream } = renderDialog();
    await user.selectOptions(screen.getByLabelText("Reach"), "linked");
    await user.selectOptions(screen.getByLabelText("Clicks away"), "1");
    await find(guide);
    stream().emit(linkedEnded([page(1)], 1));
    expect(screen.getByText("Pages linked from https://example.com/guide/ (1 click)")).toBeTruthy();
  });

  it("offers to find linked pages instead when Under this address found only the start page, replacing its result", async () => {
    const { user, find, stream } = renderDialog();

    await find(guide, "30");
    stream().emit({ ...ended("done", [page(1)]), maxPages: 30, onlyStartPage: true } as CrawlView);
    expect(screen.getByText("Nothing found under this address.")).toBeTruthy();
    expect(screen.getByText("Pages under https://example.com/guide/")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Find linked pages instead" }));
    expect(requests.at(-1)).toEqual({
      path: "/api/crawls",
      body: { url: guide, maxPages: 30, reach: "linked", clicks: 2 },
    });
    stream().emit(linkedEnded([page(1), page(2), page(3)], 2));

    expect(screen.getByText("Pages linked from https://example.com/guide/ (2 clicks)")).toBeTruthy();
    expect(screen.queryByText("Pages under https://example.com/guide/")).toBeNull();
    expect(screen.queryByText("Nothing found under this address.")).toBeNull();
    expect(ticks().map(([name]) => name)).toEqual(["🌐 Page 1.html", "🌐 Page 2.html", "🌐 Page 3.html"]);
  });

  it("says when it reads pages with the browser, and when no browser was found to read them", async () => {
    const { find, stream } = renderDialog();
    const noBrowser = "Install Microsoft Edge or Google Chrome to read pages like this.";

    await find(guide);
    stream().emit(running(guide, 12, `${guide}page-13`, true));
    expect(
      screen.getByText(`⏳ Found 12 pages… (reading with the browser, this is slower) ${guide}page-13`),
    ).toBeTruthy();
    stream().emit({ ...ended("done", [page(1, { words: 0, readable: false })]), noBrowser: true } as CrawlView);

    expect(screen.getByText(noBrowser)).toBeTruthy();
    expect(screen.getByText("Nothing readable here; it may need a login or JavaScript.")).toBeTruthy();
  });

  it("speaks Chinese", async () => {
    const user = userEvent.setup();
    renderInChinese(<SavePagesDialog onClose={() => {}} />);
    expect(screen.getByText("🌐 从链接添加网页：")).toBeTruthy();

    await user.type(screen.getByLabelText("网址"), "example.com");
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    expect(screen.getByText("这不是网址。")).toBeTruthy();

    await user.clear(screen.getByLabelText("网址"));
    await user.type(screen.getByLabelText("网址"), guide);
    await user.clear(screen.getByLabelText("最多查找的网页数"));
    await user.type(screen.getByLabelText("最多查找的网页数"), "2");
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(running(guide, 1, null));
    expect(screen.getByText("⏳ 已找到 1 个网页…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
    FakeEventSource.opened.at(-1)!.emit({
      ...ended("stoppedAtLimit", [
        page(1, { words: 160_000, alreadyFetched: true }),
        page(2, { words: 3, readable: false }),
      ]),
      maxPages: 2,
    } as CrawlView);

    expect(screen.getByText("检查了 2 个网页后停止：列出 2 个")).toBeTruthy();
    expect(screen.getByText("https://example.com/guide/ 下的网页")).toBeTruthy();
    expect(screen.getByText("160,000 字")).toBeTruthy();
    expect(screen.getByText("✓ 已抓取过")).toBeTruthy();
    expect(screen.getByText("新抓取")).toBeTruthy();
    expect(screen.getByText("这里没有可读的内容；可能需要登录或 JavaScript。")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "移除" })).toHaveLength(1);
  });

  it("speaks Chinese about reading with the browser", async () => {
    const user = userEvent.setup();
    renderInChinese(<SavePagesDialog onClose={() => {}} />);
    await user.type(screen.getByLabelText("网址"), guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    const stream = FakeEventSource.opened.at(-1)!;

    stream.emit(running(guide, 12, null, true));
    expect(screen.getByText("⏳ 已找到 12 个网页…（正在用浏览器读取，会慢一些）")).toBeTruthy();
    stream.emit({ ...ended("done", [page(1, { words: 0, readable: false })]), noBrowser: true } as CrawlView);
    expect(screen.getByText("安装 Microsoft Edge 或 Google Chrome 后才能读取这类网页。")).toBeTruthy();
  });

  it("speaks Chinese about Reach", async () => {
    const user = userEvent.setup();
    renderInChinese(<SavePagesDialog onClose={() => {}} />);
    const reach = screen.getByLabelText("范围") as HTMLSelectElement;
    expect([...reach.options].map((option) => option.text)).toEqual(["此地址下的网页", "此网页链接到的网页"]);

    await user.selectOptions(reach, "linked");
    expect((screen.getByLabelText("最多点击几次") as HTMLSelectElement).value).toBe("2");
    expect(screen.getByText("次点击以内")).toBeTruthy();
    await user.type(screen.getByLabelText("网址"), guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(linkedEnded([page(1)], 2));
    expect(screen.getByText("https://example.com/guide/ 链接到的网页（2 次点击以内）")).toBeTruthy();

    const notes = "https://example.org/notes";
    await user.type(screen.getByLabelText("网址"), notes);
    expect(reach.value).toBe("linked");
    await user.selectOptions(reach, "under");
    await user.type(screen.getByLabelText("网址"), "?all");
    expect(reach.value).toBe("under");
    await user.clear(screen.getByLabelText("网址"));
    await user.type(screen.getByLabelText("网址"), notes);
    expect(reach.value).toBe("linked");
    await user.selectOptions(reach, "under");
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit({ ...ended("done", [page(2)], notes), onlyStartPage: true } as CrawlView);
    expect(screen.getByText("这个地址下没有找到其他网页。")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "改为查找此网页链接到的网页" }));
    expect(requests.at(-1)?.body).toEqual({ url: notes, maxPages: 50, reach: "linked", clicks: 2 });
    FakeEventSource.opened.at(-1)!.emit(linkedEnded([page(2), page(3)], 2, notes));
    expect(screen.getByText(`${notes} 链接到的网页（2 次点击以内）`)).toBeTruthy();
    expect(screen.queryByText("这个地址下没有找到其他网页。")).toBeNull();
  });
});

describe("saving the ticked pages as a Page set from the dialog", () => {
  it("suggests a folder named after the start page, saves the ticked pages and opens the folder", async () => {
    const { user, find, stream } = renderDialog();
    browsed = "D:\\Study";

    await find(guide);
    stream().emit(ended("done", [page(1, { name: "The water cycle.html" }), page(2), page(3, { readable: false })]));
    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));
    await user.click(saveButton());
    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    expect(pathOf("/api/page-sets/browse")).toHaveLength(1);
    const folder = screen.getByLabelText("Folder for the Page set") as HTMLInputElement;
    expect(folder.value).toBe("D:\\Study\\The water cycle");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(pathOf("/api/page-sets/save").map(({ body }) => body)).toEqual([
      {
        folder: "D:\\Study\\The water cycle",
        webLinks: [underGuide],
        items: [{ id: page(1).id, name: "The water cycle.html", address: page(1).address }],
      },
    ]);
    expect(await screen.findByText("Saved 1 page to D:\\Study\\The water cycle")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "📂 Open folder" }));
    expect(pathOf("/api/page-sets/reveal").map(({ body }) => body)).toEqual([{ folder: "D:\\Study\\The water cycle" }]);
  });

  it("keeps a chosen folder that is already named after the start page, and says what saving into a Page set did", async () => {
    const { user, find, stream } = renderDialog();
    browsed = "D:\\Study\\Page 1";
    saveAnswer = (body) => Response.json({ folder: body.folder, added: 1, replaced: 1, kept: 4 });

    await find(guide);
    stream().emit(ended("done", [page(1), page(2)]));
    await user.click(saveButton());
    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    expect((screen.getByLabelText("Folder for the Page set") as HTMLInputElement).value).toBe("D:\\Study\\Page 1");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved 2 pages to D:\\Study\\Page 1")).toBeTruthy();
    expect(screen.getByText("1 new, 1 updated; the Page set's other pages are kept")).toBeTruthy();
  });

  it("shows why a folder was refused, and saves to a typed folder", async () => {
    const { user, find, stream } = renderDialog();
    const refusal =
      "D:\\Thesis holds other files and isn't a Page set. Choose an empty folder, or a Page set to add to.";
    saveAnswer = (body) =>
      body.folder === "D:\\Thesis"
        ? Response.json({ error: refusal }, { status: 400 })
        : Response.json({ folder: body.folder, added: 1, replaced: 0, kept: 0 });

    await find(guide);
    stream().emit(ended("done", [page(1)]));
    await user.click(saveButton());
    await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Thesis");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(refusal)).toBeTruthy();

    await user.type(screen.getByLabelText("Folder for the Page set"), "\\Rain");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved 1 page to D:\\Thesis\\Rain")).toBeTruthy();
    expect(screen.queryByText(refusal)).toBeNull();
  });

  it("keeps the Save panel in a footer below the scrolling list, its folder row wrapping, with the refusal and the saved message in it", async () => {
    const { user, find, stream } = renderDialog();
    const refusal =
      "D:\\Study is a Sessions folder, which holds only Sessions. Choose a folder inside it, or another folder.";
    saveAnswer = (body) =>
      body.folder === "D:\\Study"
        ? Response.json({ error: refusal }, { status: 400 })
        : Response.json({ folder: body.folder, added: 1, replaced: 0, kept: 0 });
    const footerOf = (element: Element) => element.closest(".save-pages-footer");

    await find(guide);
    stream().emit(
      ended(
        "done",
        Array.from({ length: 40 }, (_, i) => page(i + 1)),
      ),
    );
    const listed = screen.getByRole("checkbox", { name: "🌐 Page 40.html" });
    expect(listed.closest(".save-pages-body")).not.toBeNull();
    expect(footerOf(listed)).toBeNull();
    await user.click(saveButton());
    const folderRow = screen.getByLabelText("Folder for the Page set").closest(".page-set-row")!;
    const footer = footerOf(folderRow)!;
    expect(footer).not.toBeNull();
    expect(footer.closest(".save-pages-body")).toBeNull();
    expect(folderRow.classList.contains("wrapping-row")).toBe(true);
    expect(footerOf(saveButton())).toBe(footer);
    expect(footerOf(screen.getByRole("button", { name: "Cancel" }))).toBe(footer);

    await user.type(screen.getByLabelText("Folder for the Page set"), "D:\\Study");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(footerOf(await screen.findByText(refusal))).toBe(footer);

    await user.type(screen.getByLabelText("Folder for the Page set"), "\\Rain");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(footerOf(await screen.findByText("Saved 40 pages to D:\\Study\\Rain"))).toBe(footer);
  });

  it("suggests a folder beside the last Page set saved to, named after the start page", async () => {
    const first = renderDialog();
    const folderField = () => screen.getByLabelText("Folder for the Page set") as HTMLInputElement;
    await first.find(guide);
    first.stream().emit(ended("done", [page(1, { name: "The water cycle.html" })]));
    await first.user.click(saveButton());
    expect(folderField().value).toBe("");
    await first.user.type(folderField(), "D:\\Study\\Rain");
    await first.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved 1 page to D:\\Study\\Rain")).toBeTruthy();
    cleanup();

    const again = renderDialog();
    await again.find(guide);
    again.stream().emit(ended("done", [page(2, { name: "Tides.html" })]));
    await again.user.click(saveButton());

    expect(folderField().value).toBe("D:\\Study\\Tides");
  });

  it("speaks Chinese", async () => {
    const user = userEvent.setup();
    browsed = "D:\\Study";
    saveAnswer = (body) => Response.json({ folder: body.folder, added: 1, replaced: 1, kept: 0 });
    renderInChinese(<SavePagesDialog onClose={() => {}} />);
    await user.type(screen.getByLabelText("网址"), guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(ended("done", [page(1), page(2)]));

    await user.click(screen.getByRole("button", { name: "💾 保存到文件夹…" }));
    await user.click(screen.getByRole("button", { name: "📂 浏览…" }));
    expect((screen.getByLabelText("网页集的文件夹") as HTMLInputElement).value).toBe("D:\\Study\\Page 1");
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("已把 2 个网页保存到 D:\\Study\\Page 1")).toBeTruthy();
    expect(screen.getByText("新增 1 个，更新 1 个；网页集里的其他网页都保留")).toBeTruthy();
    expect(screen.getByRole("button", { name: "📂 打开文件夹" })).toBeTruthy();
  });
});
