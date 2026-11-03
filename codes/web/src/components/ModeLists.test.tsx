// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeData, SessionListItem } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { ModeLists } from "./ModeLists";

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

function homeWith(sessions: SessionListItem[], damagedFolders: HomeData["damagedFolders"] = []): HomeData {
  return {
    sessions,
    damagedFolders,
    takenNames: [],
    sessionsRoot: "C:\\Study\\sessions",
    sessionsFolders: { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" },
  };
}

// The group headings in order, and each group's rows as they read.
const groups = () =>
  screen.getAllByRole("heading", { level: 2 }).map((heading) => [
    heading.textContent,
    within(heading.closest("section")!)
      .getAllByRole("listitem")
      .map((row) => row.textContent),
  ]);
const rowOf = (title: string) =>
  screen.getAllByRole("listitem").find((row) => row.querySelector("strong")?.textContent === title) as HTMLElement;

// Every Session in the open Sessions folder, mixed: started in Grill or not, in Learn or not, finished, still reading.
const mixed = [
  item("Water cycle", {
    stage: "active",
    roundCount: 2,
    understoodCount: 1,
    ideaCount: 5,
    learnStage: "active",
    lessonsDoneCount: 3,
    modes: ["grill", "learn"],
  }),
  item("Tides", { stage: "briefing", ideaCount: 6, updatedAt: "2026-10-23T12:00:00.000Z" }),
  // Still being read: in progress in the Mode it was started with.
  item("Clouds", { stage: "reading", updatedAt: "2026-10-22T12:00:00.000Z" }),
  item("Lessons", { stage: "reading", modes: ["learn"], updatedAt: "2026-10-21T12:00:00.000Z" }),
  item("Rivers", { stage: "briefing", learnStage: "finished", lessonsDoneCount: 4, ideaCount: 4, modes: ["learn"] }),
  item("Ice", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4 }),
];

describe("the Grill page's lists", () => {
  it("group every Session in the open Sessions folder by where it stands in Grill", () => {
    render(<ModeLists mode="grill" home={homeWith(mixed)} />);

    expect(groups()).toEqual([
      [
        "In progress",
        [
          "▶ Continue Water cycle · Learn 3/5 lessons · Grill Round 2 · 1/5 understood · 2026-10-24 · ⧉ copy · 🗑 delete",
          "▶ Continue Tides · Grill: Briefing · 2026-10-23 · ⧉ copy · 🗑 delete",
          "▶ Continue Clouds · Reading documents · 2026-10-22 · ⧉ copy · 🗑 delete",
        ],
      ],
      [
        "Not started",
        [
          "🔥 Start grilling Lessons · Reading documents · 2026-10-21 · ⧉ copy · 🗑 delete",
          "🔥 Start grilling Rivers · Learn 4/4 lessons · finished · 2026-10-24 · ⧉ copy · 🗑 delete",
        ],
      ],
      ["Finished", ["Ice · Grill Round 5 · 4/4 understood · 2026-10-24 · ⧉ copy · 🗑 delete"]],
    ]);
  });

  it("open a Session in Grill from Continue, from Start (which starts Grill on it) and from a finished one's title", async () => {
    const user = userEvent.setup();
    render(<ModeLists mode="grill" home={homeWith(mixed)} />);

    await user.click(screen.getByRole("button", { name: "▶ Continue Tides" }));
    expect(location.pathname).toBe("/sessions/Tides/grill");
    await user.click(screen.getByRole("button", { name: "🔥 Start grilling Rivers" }));
    expect(location.pathname).toBe("/sessions/Rivers/grill");
    await user.click(screen.getByRole("button", { name: "Ice" }));
    expect(location.pathname).toBe("/sessions/Ice/grill");
  });

  it("open Home's form copying a Session from its “⧉ copy”", async () => {
    const user = userEvent.setup();
    render(<ModeLists mode="grill" home={homeWith([...mixed, item("Water cycle · v2", { stage: "finished" })])} />);

    await user.click(within(rowOf("Water cycle · v2")).getByRole("button", { name: "⧉ copy" }));
    expect(location.pathname + location.search).toBe("/?copyFrom=Water%20cycle%20%C2%B7%20v2");
    await user.click(within(rowOf("Lessons")).getByRole("button", { name: "⧉ copy" }));
    expect(location.pathname + location.search).toBe("/?copyFrom=Lessons");
  });

  it("show only the groups that have Sessions", () => {
    render(<ModeLists mode="grill" home={homeWith([item("Lessons", { stage: "reading", modes: ["learn"] })])} />);

    expect(groups().map(([heading]) => heading)).toEqual(["Not started"]);
    expect(screen.queryByText("No sessions yet.")).toBeNull();
  });

  it("say there are no sessions yet, offering a new one on Home", async () => {
    history.replaceState(null, "", "/grill");
    const user = userEvent.setup();
    render(<ModeLists mode="grill" home={homeWith([])} />);

    expect(screen.getByText("No sessions yet.")).toBeTruthy();
    expect(screen.queryAllByRole("heading")).toEqual([]);
    await user.click(screen.getByRole("button", { name: "＋ New session" }));
    expect(location.pathname + location.search).toBe("/");
  });

  it("show each damaged folder with its problem", () => {
    render(
      <ModeLists
        mode="grill"
        home={homeWith(
          [item("Ice", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4 })],
          [{ folder: "Broken", problem: "session.json is missing." }],
        )}
      />,
    );

    expect(screen.getByText(/damaged:/).textContent).toBe("⚠ Broken damaged: session.json is missing.");
    expect(screen.queryByText("No sessions yet.")).toBeNull();
  });

  it("show damaged folders, and a new session, when there are no Sessions", () => {
    render(<ModeLists mode="grill" home={homeWith([], [{ folder: "Broken", problem: "session.json is missing." }])} />);

    expect(screen.getByText(/damaged:/).textContent).toBe("⚠ Broken damaged: session.json is missing.");
    expect(screen.queryByText("No sessions yet.")).toBeNull();
    expect(screen.getByRole("button", { name: "＋ New session" })).toBeTruthy();
  });

  it("delete a Session from its row through the Delete dialog, then reload the page", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        return new Response(null, { status: 204 });
      }),
    );
    const onChanged = vi.fn();
    const user = userEvent.setup();
    render(<ModeLists mode="grill" home={homeWith(mixed)} onChanged={onChanged} />);

    await user.click(within(rowOf("Lessons")).getByRole("button", { name: "🗑 delete" }));
    expect(screen.getByRole("dialog", { name: "Delete “Lessons”?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Remove from list" }));

    expect(calls).toEqual(["/api/sessions/Lessons?deleteFolder=false"]);
    expect(onChanged).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the Learn page's lists", () => {
  it("group every Session by where it stands in Learn, opening each on its Learn page", async () => {
    const user = userEvent.setup();
    render(<ModeLists mode="learn" home={homeWith(mixed)} />);

    expect(groups()).toEqual([
      [
        "In progress",
        [
          "▶ Continue Water cycle · Learn 3/5 lessons · Grill Round 2 · 1/5 understood · 2026-10-24 · ⧉ copy · 🗑 delete",
          "▶ Continue Lessons · Reading documents · 2026-10-21 · ⧉ copy · 🗑 delete",
        ],
      ],
      [
        "Not started",
        [
          "📘 Start learning Tides · Grill: Briefing · 2026-10-23 · ⧉ copy · 🗑 delete",
          "📘 Start learning Clouds · Reading documents · 2026-10-22 · ⧉ copy · 🗑 delete",
          "📘 Start learning Ice · Grill Round 5 · 4/4 understood · 2026-10-24 · ⧉ copy · 🗑 delete",
        ],
      ],
      ["Finished", ["Rivers · Learn 4/4 lessons · finished · 2026-10-24 · ⧉ copy · 🗑 delete"]],
    ]);

    await user.click(screen.getByRole("button", { name: "▶ Continue Lessons" }));
    expect(location.pathname).toBe("/sessions/Lessons");
    await user.click(screen.getByRole("button", { name: "📘 Start learning Ice" }));
    expect(location.pathname).toBe("/sessions/Ice");
    await user.click(screen.getByRole("button", { name: "Rivers" }));
    expect(location.pathname).toBe("/sessions/Rivers");
  });
});

describe("the Mode page's lists in Chinese", () => {
  it("show the groups, rows and empty state in Chinese", () => {
    renderInChinese(<ModeLists mode="learn" home={homeWith(mixed.slice(0, 2).concat(mixed[4]!))} />);

    expect(groups()).toEqual([
      ["进行中", ["▶ 继续 Water cycle · 学习 3/5 课 · 考问第 2 轮 · 已理解 1/5 · 2026-10-24 · ⧉ 复制 · 🗑 删除"]],
      ["未开始", ["📘 开始学习 Tides · 考问：导读 · 2026-10-23 · ⧉ 复制 · 🗑 删除"]],
      ["已完成", ["Rivers · 学习 4/4 课 · 已完成 · 2026-10-24 · ⧉ 复制 · 🗑 删除"]],
    ]);
    cleanup();

    renderInChinese(<ModeLists mode="grill" home={homeWith([])} />);
    expect(screen.getByText("还没有会话。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ 新建会话" })).toBeTruthy();
  });

  it("show the Delete dialog in Chinese", async () => {
    const user = userEvent.setup();
    renderInChinese(<ModeLists mode="grill" home={homeWith([item("Tides", { stage: "briefing" })])} />);

    await user.click(screen.getByRole("button", { name: "🗑 删除" }));
    expect(screen.getByRole("dialog", { name: "删除“Tides”？" })).toBeTruthy();
    expect(screen.getByText("此操作无法撤销。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "从列表中移除" })).toBeTruthy();
  });
});
