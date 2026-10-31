// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrawlView, FoundItem, HomeData, SessionListItem } from "../../../shared/schemas";
import { FakeEventSource } from "../fakeEventSource";
import { renderInChinese } from "../renderInChinese";
import { WelcomePage } from "./WelcomePage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function item(id: string, fields: Partial<SessionListItem>): SessionListItem {
  return {
    id,
    title: id,
    createdAt: "2026-10-20T12:00:00.000Z",
    updatedAt: "2026-10-24T12:00:00.000Z",
    stage: "active",
    roundCount: 0,
    understoodCount: 0,
    ideaCount: 0,
    lessonsDoneCount: 0,
    modes: ["grill"],
    ...fields,
  };
}

function serve(sessions: SessionListItem[]): void {
  const home: HomeData = {
    sessions,
    damagedFolders: [],
    takenNames: [],
    sessionsRoot: "C:\\Study\\sessions",
    sessionsFolders: { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" },
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(home)),
  );
}

const continueRows = () =>
  screen.getAllByRole("button").filter((button) => button.closest(".continue-sessions") !== null);

describe("the Welcome page", () => {
  it("offers a card per Mode, each opening that Mode's new-Session form", async () => {
    serve([]);
    const user = userEvent.setup();
    render(<WelcomePage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Tutors");
    expect(screen.getByText("Understand your documents, with Claude.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "📘 Learn" })).toBeTruthy();
    expect(screen.getByText("Short lessons on each key idea, each ending with a quick quiz.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "🔥 Grill" })).toBeTruthy();
    expect(screen.getByText("Questions until each key idea sticks, from warm-up to grill level.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "＋ New Learn session" }));
    expect(location.pathname).toBe("/learn");
    await user.click(screen.getByRole("button", { name: "＋ New Grill session" }));
    expect(location.pathname).toBe("/grill");
  });

  it("shows how it works while there are no Sessions, and nothing to continue", async () => {
    serve([]);
    render(<WelcomePage />);

    expect(await screen.findByRole("heading", { name: "How it works" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((step) => step.textContent)).toEqual([
      "Drop your documents, or add pages from a web link.",
      "Say what matters: what to focus on, why, and how deep.",
      "Learn with short lessons, or let Grill question you until it sticks.",
    ]);
    expect(screen.queryByRole("heading", { name: "Continue" })).toBeNull();
  });

  it("lists the Sessions in progress, a row per Mode, newest first, each opening that Mode", async () => {
    serve([
      item("Rivers", {
        stage: "active",
        roundCount: 2,
        understoodCount: 4,
        ideaCount: 7,
        learnStage: "active",
        lessonsDoneCount: 3,
        modes: ["grill", "learn"],
        updatedAt: "2026-10-25T12:00:00.000Z",
      }),
      item("Tides", { stage: "briefing", modes: ["learn"] }),
      item("Ice", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4 }),
      item("Clouds", { stage: "reading", modes: ["learn"], updatedAt: "2026-10-22T12:00:00.000Z" }),
    ]);
    const user = userEvent.setup();
    render(<WelcomePage />);

    expect(await screen.findByRole("heading", { name: "Continue" })).toBeTruthy();
    expect(continueRows().map((row) => row.textContent)).toEqual([
      "▶ Rivers · Learn 3/7 lessons · 2026-10-25",
      "▶ Rivers · Grill Round 2 · 4/7 understood · 2026-10-25",
      "▶ Tides · Learn: Briefing · 2026-10-24",
      "▶ Clouds · Reading documents · 2026-10-22",
    ]);
    expect(screen.queryByRole("heading", { name: "How it works" })).toBeNull();

    await user.click(screen.getByRole("button", { name: /^▶ Rivers.*Grill Round/ }));
    expect(location.pathname).toBe("/sessions/Rivers/grill");
    await user.click(screen.getByRole("button", { name: /^▶ Rivers.*Learn 3/ }));
    expect(location.pathname).toBe("/sessions/Rivers");
  });

  it("shows at most five rows, and links to each Mode's full list", async () => {
    serve(["A", "B", "C", "D", "E", "F"].map((id) => item(id, { stage: "briefing" })));
    const user = userEvent.setup();
    render(<WelcomePage />);

    await screen.findByRole("heading", { name: "Continue" });
    expect(continueRows().map((row) => row.textContent?.split(" · ")[0])).toEqual(["▶ A", "▶ B", "▶ C", "▶ D", "▶ E"]);
    await user.click(screen.getByRole("button", { name: "All Grill sessions" }));
    expect(location.pathname).toBe("/grill");
    await user.click(screen.getByRole("button", { name: "All Learn sessions" }));
    expect(location.pathname).toBe("/learn");
  });

  it("offers the full lists, with nothing to continue, once every Session is finished", async () => {
    serve([item("Ice", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4 })]);
    render(<WelcomePage />);

    expect(await screen.findByRole("button", { name: "All Grill sessions" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Continue" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "How it works" })).toBeNull();
  });

  it("says when the server can't be reached, keeping the Mode cards", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    render(<WelcomePage />);

    expect(await screen.findByText("Couldn't reach the Learn & Grill server. Is it running?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ New Learn session" })).toBeTruthy();
  });
});

describe("the Welcome page in Chinese", () => {
  it("shows the cards, how it works and the rows in Chinese", async () => {
    serve([]);
    renderInChinese(<WelcomePage />);

    expect(screen.getByText("借助 Claude，弄懂你的文档。")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "📘 学习" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ 新建考问会话" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "使用方法" })).toBeTruthy();
    cleanup();

    serve([item("Tides", { stage: "briefing" })]);
    renderInChinese(<WelcomePage />);
    expect(await screen.findByRole("heading", { name: "继续" })).toBeTruthy();
    expect(continueRows().map((row) => row.textContent)).toEqual(["▶ Tides · 考问：导读 · 2026-10-24"]);
    expect(screen.getByRole("button", { name: "全部学习会话" })).toBeTruthy();
  });
});

describe("saving pages from a link on the Welcome page", () => {
  const guide = "https://example.com/guide/";
  const page = (n: number): FoundItem => ({
    id: String(n).repeat(64),
    name: `Page ${n}.html`,
    address: `${guide}page-${n}.html`,
    type: "html",
    words: 1000,
    readable: true,
    alreadyFetched: false,
  });
  const crawlView = (state: "running" | "done", items: FoundItem[] = []): CrawlView =>
    state === "running"
      ? {
          id: "crawl",
          url: guide,
          maxPages: 50,
          reach: "under",
          state,
          found: 1,
          fetching: `${guide}page-1.html`,
          rendering: false,
        }
      : {
          id: "crawl",
          url: guide,
          maxPages: 50,
          reach: "under",
          state,
          items,
          duplicates: 0,
          onlyStartPage: false,
          noBrowser: false,
        };
  const requests: { path: string; body: unknown }[] = [];

  beforeEach(() => {
    localStorage.clear();
    requests.length = 0;
    FakeEventSource.opened = [];
    serve([]);
    const home = vi.mocked(fetch);
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        requests.push({ path, body });
        if (path === "/api/crawls") return Response.json(crawlView("running"), { status: 201 });
        if (path === "/api/page-sets/browse") return Response.json({ folder: "D:\\Study" });
        if (path === "/api/page-sets/save") {
          return Response.json({ folder: body.folder, added: body.items.length, replaced: 0, kept: 0 });
        }
        return home(path, init);
      }),
    );
  });

  it("opens the link row in a dialog below the Mode cards, finds the pages and saves the ticked ones to a folder", async () => {
    const user = userEvent.setup();
    render(<WelcomePage />);
    const entry = screen.getByRole("button", { name: "💾 Save pages from a link…" });
    expect(entry.compareDocumentPosition(document.querySelector(".mode-cards")!)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );

    await user.click(entry);
    const dialog = screen.getByRole("dialog", { name: "Save pages from a link" });
    expect(dialog.textContent).toContain("No session is made.");
    expect(screen.getByLabelText("Reach")).toBeTruthy();
    expect(screen.getByLabelText("Most pages to find")).toBeTruthy();
    await user.type(screen.getByLabelText("Web link"), guide);
    await user.click(screen.getByRole("button", { name: "Find pages" }));
    FakeEventSource.opened.at(-1)!.emit(crawlView("running"));
    expect(screen.getByText(`⏳ Found 1 page… ${guide}page-1.html`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    FakeEventSource.opened.at(-1)!.emit(crawlView("done", [page(1), page(2)]));
    await user.click(screen.getByRole("checkbox", { name: "🌐 Page 2.html" }));

    await user.click(screen.getByRole("button", { name: "💾 Save to a folder…" }));
    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    expect((screen.getByLabelText("Folder for the Page set") as HTMLInputElement).value).toBe("D:\\Study\\Page 1");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(requests.filter(({ path }) => path === "/api/page-sets/save").map(({ body }) => body)).toEqual([
      {
        folder: "D:\\Study\\Page 1",
        webLinks: [{ address: guide, reach: "under" }],
        items: [{ id: page(1).id, name: "Page 1.html", address: page(1).address }],
      },
    ]);
    expect(await screen.findByText("Saved 1 page to D:\\Study\\Page 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "📂 Open folder" })).toBeTruthy();

    await user.click(screen.getByTitle("Close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("speaks Chinese", async () => {
    const user = userEvent.setup();
    renderInChinese(<WelcomePage />);

    await user.click(screen.getByRole("button", { name: "💾 从链接保存网页…" }));
    const dialog = screen.getByRole("dialog", { name: "从链接保存网页" });
    expect(dialog.textContent).toContain("不会创建会话。");
    await user.type(screen.getByLabelText("网址"), guide);
    await user.click(screen.getByRole("button", { name: "查找网页" }));
    FakeEventSource.opened.at(-1)!.emit(crawlView("done", [page(1)]));
    await user.click(screen.getByRole("button", { name: "💾 保存到文件夹…" }));
    await user.type(screen.getByLabelText("网页集的文件夹"), "D:\\Study\\Rain");
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("已把 1 个网页保存到 D:\\Study\\Rain")).toBeTruthy();
  });
});
