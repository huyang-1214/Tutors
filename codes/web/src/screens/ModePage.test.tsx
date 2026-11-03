// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeData, SessionListItem } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { ModePage } from "./ModePage";

function item(id: string, fields: Partial<SessionListItem>): SessionListItem {
  return {
    id,
    title: id,
    createdAt: "2026-10-20T12:00:00.000Z",
    updatedAt: "2026-10-24T12:00:00.000Z",
    stage: "briefing",
    roundCount: 0,
    understoodCount: 0,
    ideaCount: 3,
    lessonsDoneCount: 0,
    modes: ["grill"],
    ...fields,
  };
}

const home: HomeData = {
  sessions: [item("Tides", {}), item("Lessons", { modes: ["learn"] })],
  damagedFolders: [],
  takenNames: ["Tides", "Lessons"],
  sessionsRoot: "C:\\Study\\sessions",
  sessionsFolders: { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" },
};
const requests: { path: string; method: string }[] = [];

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      requests.push({ path, method: init?.method ?? "GET" });
      if (path === "/api/sessions") return Response.json(home);
      if (path === "/api/removed-sessions") return Response.json({ sessions: [] });
      return new Response(null, { status: 204 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const homeLoads = () => requests.filter(({ path, method }) => path === "/api/sessions" && method === "GET");

describe("the Grill page", () => {
  it("opens with the Sessions folder bar, Grill's heading and line, and the Sessions grouped, with no form", async () => {
    render(<ModePage mode="grill" />);

    expect(await screen.findByText("📁 Sessions folder:")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("🔥 Grill");
    expect(screen.getByText("Questions until each key idea sticks, from warm-up to grill level.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "▶ Continue Tides" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🔥 Start grilling Lessons" })).toBeTruthy();
    expect(screen.queryByText("Drop documents here")).toBeNull();
    expect(screen.queryByRole("button", { name: /^🔥 Start with Grill/ })).toBeNull();
  });

  it("opens the Restore dialog from beside its heading", async () => {
    const user = userEvent.setup();
    render(<ModePage mode="grill" />);

    const restore = await screen.findByRole("button", { name: "↺ Restore" });
    expect(restore.parentElement).toBe(screen.getByRole("heading", { level: 1 }).parentElement);
    await user.click(restore);
    expect(screen.getByRole("dialog", { name: "↺ Restore a session" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "✕" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("loads the Sessions again once one is deleted", async () => {
    const user = userEvent.setup();
    render(<ModePage mode="grill" />);
    const tides = (await screen.findByRole("button", { name: "▶ Continue Tides" })).closest("li") as HTMLElement;

    await user.click(within(tides).getByRole("button", { name: "🗑 delete" }));
    await user.click(screen.getByRole("button", { name: "Remove from list" }));

    await vi.waitFor(() => expect(homeLoads()).toHaveLength(2));
  });

  it("says when the server can't be reached, keeping its heading", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ModePage mode="grill" />);

    expect(await screen.findByText("Couldn't reach the Learn & Grill server. Is it running?")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("🔥 Grill");
    expect(screen.queryByRole("button", { name: "↺ Restore" })).toBeNull();
  });
});

describe("the Learn page", () => {
  it("has Learn's heading and line, and groups the Sessions by where they stand in Learn", async () => {
    render(<ModePage mode="learn" />);

    expect(await screen.findByRole("button", { name: "▶ Continue Lessons" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("📘 Learn");
    expect(screen.getByText("Short lessons on each key idea, each ending with a quick quiz.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "📘 Start learning Tides" })).toBeTruthy();
  });
});

describe("the Mode page in Chinese", () => {
  it("shows the heading, the folder bar, the groups and the Restore dialog in Chinese", async () => {
    const user = userEvent.setup();
    renderInChinese(<ModePage mode="grill" />);

    expect(await screen.findByText("📁 会话文件夹：")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("🔥 考问");
    expect(screen.getByText("从热身级到考问级不断向你提问，直到每个关键概念都真正记住。")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "未开始" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "↺ 恢复" }));
    expect(screen.getByRole("dialog", { name: "↺ 恢复会话" })).toBeTruthy();
    expect(await screen.findByText("没有。已删除的文件夹无法恢复。")).toBeTruthy();
    expect(screen.getByLabelText(/^或者从其他文件夹恢复/)).toBeTruthy();
  });

  it("says in Chinese when the page can't be loaded", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    renderInChinese(<ModePage mode="learn" />);

    expect(await screen.findByText("连接不上 Learn & Grill 服务器。它在运行吗？")).toBeTruthy();
  });
});
