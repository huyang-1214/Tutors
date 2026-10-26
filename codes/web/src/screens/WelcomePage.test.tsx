// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeData, SessionListItem } from "../../../shared/schemas";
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
