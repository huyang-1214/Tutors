// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeData, SessionListItem } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
import { HomeLists } from "./HomeLists";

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

const playing = [
  item("Water cycle", { stage: "active", roundCount: 2, understoodCount: 1, ideaCount: 5 }),
  item("Tides", { stage: "briefing", ideaCount: 6, updatedAt: "2026-10-23T12:00:00.000Z" }),
  item("Clouds", { stage: "reading", updatedAt: "2026-10-22T12:00:00.000Z" }),
  item("Rivers", { stage: "final", roundCount: 4, understoodCount: 3, ideaCount: 3 }),
  item("Ice", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4 }),
];

describe("the home lists", () => {
  it("offers to continue every Session in progress, with its progress", () => {
    render(<HomeLists mode="grill" home={homeWith(playing)} />);

    const continues = screen.getAllByRole("button", { name: /^▶ Continue/ });
    expect(continues.map((button) => button.textContent)).toEqual([
      "▶ Continue Water cycle · Grill Round 2 · 1/5 understood",
      "▶ Continue Tides · Grill: Briefing",
      "▶ Continue Clouds · Reading documents",
      "▶ Continue Rivers · Grill Round 4 · 3/3 understood",
    ]);
  });

  it("lists every Session under Recent sessions with its date, stage chip and progress", () => {
    render(<HomeLists mode="grill" home={homeWith(playing)} />);

    expect(screen.getByRole("heading", { name: "Recent sessions" })).toBeTruthy();
    const rows = screen.getAllByRole("listitem").filter((row) => row.closest(".recent-sessions") !== null);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Water cycle · 2026-10-24 · In progress · Grill Round 2 · 1/5 understood · ⧉ copy · 🗑 delete",
      "Tides · 2026-10-23 · In progress · Grill: Briefing · ⧉ copy · 🗑 delete",
      "Clouds · 2026-10-22 · Reading · Reading documents · ⧉ copy · 🗑 delete",
      "Rivers · 2026-10-24 · In progress · Grill Round 4 · 3/3 understood · ⧉ copy · 🗑 delete",
      "Ice · 2026-10-24 · Finished · Grill Round 5 · 4/4 understood · ⧉ copy · 🗑 delete",
    ]);
  });

  it("opens the Copy form for a Session from its “⧉ copy”", async () => {
    const user = userEvent.setup();
    render(<HomeLists mode="grill" home={homeWith([item("Water cycle · v2", { stage: "finished" })])} />);

    await user.click(screen.getByRole("button", { name: "⧉ copy" }));

    expect(location.pathname + location.search).toBe("/grill?copyFrom=Water%20cycle%20%C2%B7%20v2");
  });

  it("opens a Session from its Continue item or its title", async () => {
    const user = userEvent.setup();
    render(<HomeLists mode="grill" home={homeWith(playing)} />);

    await user.click(screen.getByRole("button", { name: /^▶ Continue Tides/ }));
    expect(location.pathname).toBe("/sessions/Tides/grill");

    await user.click(screen.getByRole("button", { name: "Ice" }));
    expect(location.pathname).toBe("/sessions/Ice/grill");
  });

  it("says there are no sessions yet, and offers nothing to continue", () => {
    render(<HomeLists mode="grill" home={homeWith([])} />);

    expect(screen.getByText("No sessions yet.")).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: /^▶ Continue/ })).toEqual([]);
  });

  it("shows each damaged folder with its problem", () => {
    render(
      <HomeLists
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

  it("lists only Sessions begun in Grill", () => {
    render(<HomeLists mode="grill" home={homeWith([item("Lessons", { stage: "reading", modes: ["learn"] })])} />);

    expect(screen.getByText("No sessions yet.")).toBeTruthy();
  });

  it("deletes a Session from its row through the Delete dialog, then reloads the home", async () => {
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
    render(<HomeLists mode="grill" home={homeWith(playing)} onChanged={onChanged} />);

    const tides = screen.getAllByRole("listitem").find((row) => row.textContent?.startsWith("Tides")) as HTMLElement;
    await user.click(within(tides).getByRole("button", { name: "🗑 delete" }));
    expect(screen.getByRole("dialog", { name: "Delete “Tides”?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Remove from list" }));

    expect(calls).toEqual(["/api/sessions/Tides?deleteFolder=false"]);
    expect(onChanged).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers to grill a Session begun in Learn", async () => {
    const user = userEvent.setup();
    render(
      <HomeLists
        mode="grill"
        home={homeWith([
          item("Water cycle", { stage: "active", roundCount: 2, understoodCount: 1, ideaCount: 5 }),
          item("Lessons", {
            stage: "briefing",
            learnStage: "active",
            lessonsDoneCount: 2,
            ideaCount: 6,
            modes: ["learn"],
          }),
        ])}
      />,
    );

    const picker = screen.getByRole("combobox", { name: "Or grill a session you began in Learn" }) as HTMLSelectElement;
    expect([...picker.options].map((option) => option.textContent)).toEqual(["Lessons · Learn 2/6 lessons"]);
    await user.click(screen.getByRole("button", { name: "🔥 Start Grill" }));

    expect(location.pathname).toBe("/sessions/Lessons/grill");
  });

  it("opens the Restore dialog from beside Recent sessions, even with no Sessions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ sessions: [] }))),
    );
    const user = userEvent.setup();
    render(<HomeLists mode="grill" home={homeWith([])} />);

    await user.click(screen.getByRole("button", { name: "↺ Restore" }));

    expect(screen.getByRole("dialog", { name: "↺ Restore a session" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "✕" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the Learn home lists", () => {
  const learning = [
    item("Water cycle", { stage: "reading", modes: ["learn"] }),
    item("Tides", { stage: "briefing", learnStage: "briefing", ideaCount: 6, modes: ["learn"] }),
    item("Rivers", {
      stage: "active",
      roundCount: 3,
      understoodCount: 2,
      ideaCount: 5,
      learnStage: "active",
      lessonsDoneCount: 3,
      modes: ["grill", "learn"],
    }),
    item("Ice", { stage: "briefing", learnStage: "finished", lessonsDoneCount: 4, ideaCount: 4, modes: ["learn"] }),
    item("Clouds", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4, modes: ["grill"] }),
  ];

  it("lists Learn's Sessions with Learn's stage chip, and both Modes' progress", () => {
    render(<HomeLists mode="learn" home={homeWith(learning)} />);

    const rows = screen.getAllByRole("listitem").filter((row) => row.closest(".recent-sessions") !== null);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Water cycle · 2026-10-24 · Reading · Reading documents · ⧉ copy · 🗑 delete",
      "Tides · 2026-10-24 · In progress · Learn: Briefing · ⧉ copy · 🗑 delete",
      "Rivers · 2026-10-24 · In progress · Learn 3/5 lessons · Grill Round 3 · 2/5 understood · ⧉ copy · 🗑 delete",
      "Ice · 2026-10-24 · Finished · Learn 4/4 lessons · finished · ⧉ copy · 🗑 delete",
    ]);
  });

  it("offers to continue every Session in progress in Learn, on its Learn page", async () => {
    const user = userEvent.setup();
    render(<HomeLists mode="learn" home={homeWith(learning)} />);

    const continues = screen.getAllByRole("button", { name: /^▶ Continue/ });
    expect(continues.map((button) => button.textContent)).toEqual([
      "▶ Continue Water cycle · Reading documents",
      "▶ Continue Tides · Learn: Briefing",
      "▶ Continue Rivers · Learn 3/5 lessons · Grill Round 3 · 2/5 understood",
    ]);
    await user.click(screen.getByRole("button", { name: /^▶ Continue Tides/ }));
    expect(location.pathname).toBe("/sessions/Tides");
    await user.click(screen.getAllByRole("button", { name: "⧉ copy" })[0] as HTMLElement);
    expect(location.pathname + location.search).toBe("/?copyFrom=Water%20cycle");
  });

  it("offers to learn a Session begun in Grill, opening its Learn page", async () => {
    const user = userEvent.setup();
    render(<HomeLists mode="learn" home={homeWith(learning)} />);

    const picker = screen.getByRole("combobox", { name: "Or learn a session you began in Grill" }) as HTMLSelectElement;
    expect([...picker.options].map((option) => option.textContent)).toEqual([
      "Clouds · Grill Round 5 · 4/4 understood",
    ]);
    await user.click(screen.getByRole("button", { name: "📘 Start Learn" }));

    expect(location.pathname).toBe("/sessions/Clouds");
  });

  it("offers no picker on a Copy's home", () => {
    render(<HomeLists mode="learn" home={homeWith(learning)} copying />);

    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("the home lists in Chinese", () => {
  const renderInChinese = (mode: "grill" | "learn", home: HomeData) =>
    render(
      <LanguageProvider initial="zh">
        <HomeLists mode={mode} home={home} />
      </LanguageProvider>,
    );

  it("show the rows, chips, progress and picker in Chinese", () => {
    renderInChinese(
      "learn",
      homeWith([
        item("Tides", { stage: "briefing", learnStage: "briefing", ideaCount: 6, modes: ["learn"] }),
        item("Rivers", {
          stage: "active",
          roundCount: 3,
          understoodCount: 2,
          ideaCount: 5,
          learnStage: "active",
          lessonsDoneCount: 3,
          modes: ["grill", "learn"],
        }),
        item("Clouds", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4, modes: ["grill"] }),
      ]),
    );

    expect(screen.getByRole("heading", { name: "最近的会话" })).toBeTruthy();
    const rows = screen.getAllByRole("listitem").filter((row) => row.closest(".recent-sessions") !== null);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Tides · 2026-10-24 · 进行中 · 学习：导读 · ⧉ 复制 · 🗑 删除",
      "Rivers · 2026-10-24 · 进行中 · 学习 3/5 课 · 考问第 3 轮 · 已理解 2/5 · ⧉ 复制 · 🗑 删除",
    ]);
    expect(screen.getAllByRole("button", { name: /^▶ 继续/ })[0]?.textContent).toBe("▶ 继续 Tides · 学习：导读");
    expect(screen.getByRole("combobox", { name: "或者学习一个在考问中开始的会话" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "📘 开始学习" })).toBeTruthy();
  });

  it("show the Delete and Restore dialogs in Chinese", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ sessions: [] }))),
    );
    const user = userEvent.setup();
    renderInChinese("grill", homeWith([item("Tides", { stage: "briefing" })]));

    await user.click(screen.getByRole("button", { name: "🗑 删除" }));
    expect(screen.getByRole("dialog", { name: "删除“Tides”？" })).toBeTruthy();
    expect(screen.getByText("此操作无法撤销。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "从列表中移除" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "取消" }));

    await user.click(screen.getByRole("button", { name: "↺ 恢复" }));
    expect(screen.getByRole("dialog", { name: "↺ 恢复会话" })).toBeTruthy();
    expect(await screen.findByText("没有。已删除的文件夹无法恢复。")).toBeTruthy();
    expect(screen.getByLabelText(/^或者从其他文件夹恢复/)).toBeTruthy();
  });
});
