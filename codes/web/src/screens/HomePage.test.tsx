// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "../language";
import { HomePage } from "./HomePage";

const home = {
  sessions: [],
  damagedFolders: [],
  takenNames: ["Water cycle"],
  sessionsRoot: "C:\\Study\\sessions",
  sessionsFolders: { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" },
};
const prefill = {
  copiedFrom: "Water cycle",
  suggestedName: "Water cycle copy",
  directions: "Focus on rain.",
  model: "claude-opus-5-5",
  files: [{ name: "notes.md", sha256: "a".repeat(64) }],
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/sessions") return Response.json(home);
      if (path === "/api/sessions/Water%20cycle/copy-prefill") return Response.json(prefill);
      return Response.json({ error: "Session not found." }, { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Grill home", () => {
  it("opens with the Sessions folder bar and the new-Session form", async () => {
    render(<HomePage mode="grill" />);

    expect(await screen.findByText("📁 Sessions folder:")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("What do you want to understand today?");
    expect(screen.queryByText(/^⧉ Copying/)).toBeNull();
  });

  it("becomes “Copy as new session”, without the Sessions folder bar, when it copies a Session", async () => {
    render(<HomePage mode="grill" copyFrom="Water cycle" />);

    expect((await screen.findByText(/^⧉ Copying/)).textContent).toBe(
      "⧉ Copying Water cycle. The original session is untouched; change anything before Start.",
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Copy as new session");
    expect(screen.getByText("📄 notes.md")).toBeTruthy();
    expect(screen.queryByText("📁 Sessions folder:")).toBeNull();
  });

  it("says when the Session to copy can't be loaded", async () => {
    render(<HomePage mode="grill" copyFrom="Nowhere" />);

    expect(await screen.findByText("Couldn't load “Nowhere” to copy: Session not found.")).toBeTruthy();
  });
});

describe("the home in Chinese", () => {
  const renderInChinese = (mode: "grill" | "learn", copyFrom?: string) =>
    render(
      <LanguageProvider initial="zh">
        <HomePage mode={mode} copyFrom={copyFrom} />
      </LanguageProvider>,
    );

  it("shows the hero, the Sessions folder bar and the form in Chinese", async () => {
    renderInChinese("learn");

    expect(await screen.findByText("📁 会话文件夹：")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("今天你想弄懂什么？");
    expect(screen.getByText("放入你的文档，说明哪些内容重要，学习会用一节节短课讲解每个关键概念。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ 添加文件夹…" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "最近的会话" })).toBeTruthy();
  });

  it("says in Chinese when the server didn't respond", async () => {
    vi.mocked(fetch).mockImplementation(async (path) => {
      if (path === "/api/sessions") return Response.json(home);
      throw new TypeError("Failed to fetch");
    });
    renderInChinese("grill", "Water cycle");

    expect(await screen.findByText("无法载入“Water cycle”来复制：服务器没有响应。")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("复制为新会话");
  });

  it("says in Chinese when the home can't be loaded", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    renderInChinese("grill");

    expect(await screen.findByText("连接不上 Learn & Grill 服务器。它在运行吗？")).toBeTruthy();
  });
});
