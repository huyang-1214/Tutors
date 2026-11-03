// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CopyPrefill, HomeData, SessionListItem, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { HomePage } from "./HomePage";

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

function homeWith(sessions: SessionListItem[], sessionsRoot = "C:\\Study\\sessions"): HomeData {
  return {
    sessions,
    damagedFolders: [],
    takenNames: sessions.map(({ id }) => id),
    sessionsRoot,
    sessionsFolders: { folders: ["C:\\Study\\sessions", "D:\\Work\\sessions"], currentFolder: sessionsRoot },
  };
}

const prefill: CopyPrefill = {
  copiedFrom: "Water cycle",
  suggestedName: "Water cycle copy",
  directions: "Focus on rain.",
  model: "claude-opus-5-5",
  files: [{ name: "notes.md", sha256: "a".repeat(64) }],
  webLinks: [],
};

const viewOf = (id: string): SessionView => ({
  session: {
    id,
    title: id,
    createdAt: "2026-10-24T10:00:00.000Z",
    updatedAt: "2026-10-24T10:00:00.000Z",
    model: "claude-opus-5-5",
    directions: "",
    files: [{ name: "notes.md", type: "md", path: "docs/notes.md", sha256: "a".repeat(64) }],
    ideas: [],
    glossary: [],
    notes: [],
  },
  grill: null,
  learn: null,
  translation: null,
  busy: null,
  error: null,
});

// The server: the open Sessions folder's Sessions (`D:\Work\sessions` once it is opened), the Session to copy, and a
// new Session's view.
function serve(sessions: SessionListItem[]): { path: string; init?: RequestInit }[] {
  const requests: { path: string; init?: RequestInit }[] = [];
  let open = "C:\\Study\\sessions";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      requests.push({ path, init });
      if (path === "/api/sessions" && init?.method === "POST") return Response.json(viewOf("Copied"), { status: 201 });
      if (path === "/api/sessions")
        return Response.json(homeWith(open === "C:\\Study\\sessions" ? sessions : [], open));
      if (path === "/api/sessions-folders") {
        open = JSON.parse(String(init?.body)).folder;
        return Response.json(homeWith([], open).sessionsFolders);
      }
      if (path === "/api/sessions/Water%20cycle/copy-prefill") return Response.json(prefill);
      return Response.json({ error: "Session not found." }, { status: 404 });
    }),
  );
  return requests;
}

const continueRows = () =>
  screen.getAllByRole("button").filter((button) => button.closest(".continue-sessions") !== null);

describe("Home", () => {
  it("opens with the Sessions folder bar, the hero and the new-Session form, ending with a Start button per Mode", async () => {
    serve([]);
    render(<HomePage />);

    expect(await screen.findByText("📁 Sessions folder:")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("What do you want to understand today?");
    expect(
      screen.getByText(
        "Drop your documents, say what matters, then learn each key idea in short lessons, or let Grill question you until it sticks.",
      ),
    ).toBeTruthy();
    const form = document.querySelector("form.new-session")!;
    expect(form.textContent).toContain("Drop documents here");
    // "Save pages from a link" is the form's only: its Page set joins the form.
    expect(screen.getAllByRole("button", { name: "💾 Save pages from a link…" }).map((b) => b.closest("form"))).toEqual(
      [form],
    );
    expect(
      [...form.querySelectorAll(".form-footer button")].map((button) => [
        button.textContent,
        (button as HTMLButtonElement).disabled,
      ]),
    ).toEqual([
      ["📘 Start with Learn", true],
      ["🔥 Start with Grill", true],
    ]);
    expect(screen.queryByRole("heading", { name: "📘 Learn" })).toBeNull();
    expect(screen.queryByText(/^⧉ Copying/)).toBeNull();
  });

  it("creates the Session from a Start button, in that Mode, and opens it there", async () => {
    const requests = serve([]);
    const user = userEvent.setup();
    render(<HomePage />);
    await user.upload(await screen.findByLabelText("Choose documents"), [new File(["abc"], "notes.md")]);
    await screen.findByText(/^📁 C:/);

    await user.click(screen.getByRole("button", { name: "🔥 Start with Grill" }));

    await waitFor(() => expect(location.pathname).toBe("/sessions/Copied/grill"));
    const posted = requests.find(({ init }) => init?.method === "POST")!.init!.body as FormData;
    expect(posted.get("startWith")).toBe("grill");
  });

  it("loads the form and lists again for another Sessions folder", async () => {
    serve([item("Tides", { stage: "briefing" })]);
    const user = userEvent.setup();
    render(<HomePage />);
    expect(await screen.findByRole("heading", { name: "Continue" })).toBeTruthy();

    await user.selectOptions(screen.getByLabelText("📁 Sessions folder:"), "D:\\Work\\sessions");

    expect(await screen.findByRole("heading", { name: "How it works" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Continue" })).toBeNull();
  });

  it("shows how it works below the form while there are no Sessions, and nothing to continue", async () => {
    serve([]);
    render(<HomePage />);

    const heading = await screen.findByRole("heading", { name: "How it works" });
    expect(document.querySelector("form.new-session")!.compareDocumentPosition(heading)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect([...document.querySelectorAll(".how-it-works li")].map((step) => step.textContent)).toEqual([
      "Drop your documents, or add pages from a web link.",
      "Say what matters: what to focus on, why, and how deep.",
      "Learn with short lessons, or let Grill question you until it sticks.",
    ]);
    expect(screen.queryByRole("heading", { name: "Continue" })).toBeNull();
  });

  it("lists the Sessions in progress below the form, a row per Mode, newest first, each opening that Mode", async () => {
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
    render(<HomePage />);

    const heading = await screen.findByRole("heading", { name: "Continue" });
    expect(document.querySelector("form.new-session")!.compareDocumentPosition(heading)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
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

  it("shows at most five rows, and links to each Mode's page", async () => {
    serve(["A", "B", "C", "D", "E", "F"].map((id) => item(id, { stage: "briefing" })));
    const user = userEvent.setup();
    render(<HomePage />);

    await screen.findByRole("heading", { name: "Continue" });
    expect(continueRows().map((row) => row.textContent?.split(" · ")[0])).toEqual(["▶ A", "▶ B", "▶ C", "▶ D", "▶ E"]);
    await user.click(screen.getByRole("button", { name: "All Grill sessions" }));
    expect(location.pathname).toBe("/grill");
    await user.click(screen.getByRole("button", { name: "All Learn sessions" }));
    expect(location.pathname).toBe("/learn");
  });

  it("offers the Mode pages, with nothing to continue, once every Session is finished", async () => {
    serve([item("Ice", { stage: "finished", roundCount: 5, understoodCount: 4, ideaCount: 4 })]);
    render(<HomePage />);

    expect(await screen.findByRole("button", { name: "All Grill sessions" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Continue" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "How it works" })).toBeNull();
  });

  it("says when the server can't be reached, keeping the hero", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    render(<HomePage />);

    expect(await screen.findByText("Couldn't reach the Learn & Grill server. Is it running?")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("What do you want to understand today?");
  });
});

describe("Home copying a Session", () => {
  it("becomes “Copy as new session”, the form filled from it, with both Start buttons and no Sessions folder bar", async () => {
    serve([item("Water cycle", { stage: "finished" })]);
    render(<HomePage copyFrom="Water cycle" />);

    expect((await screen.findByText(/^⧉ Copying/)).textContent).toBe(
      "⧉ Copying Water cycle. The original session is untouched; change anything before Start.",
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Copy as new session");
    expect(screen.getByText("📄 notes.md")).toBeTruthy();
    expect((screen.getByLabelText(/^Directions/) as HTMLTextAreaElement).value).toBe("Focus on rain.");
    expect(screen.getByRole("button", { name: "📘 Start with Learn" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🔥 Start with Grill" })).toBeTruthy();
    expect(screen.queryByText("📁 Sessions folder:")).toBeNull();
  });

  it("says when the Session to copy can't be loaded", async () => {
    serve([]);
    render(<HomePage copyFrom="Nowhere" />);

    expect(await screen.findByText("Couldn't load “Nowhere” to copy: Session not found.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "📘 Start with Learn" })).toBeNull();
  });
});

describe("Home in Chinese", () => {
  it("shows the hero, the folder bar, the form, how it works and the rows in Chinese", async () => {
    serve([]);
    renderInChinese(<HomePage />);

    expect(await screen.findByText("📁 会话文件夹：")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("今天你想弄懂什么？");
    expect(
      screen.getByText(
        "放入你的文档，说明哪些内容重要，然后用一节节短课学懂每个关键概念，或者让考问不断向你提问，直到你真正记住。",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "📘 从学习开始" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🔥 从考问开始" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "使用方法" })).toBeTruthy();
    cleanup();

    serve([item("Tides", { stage: "briefing" })]);
    renderInChinese(<HomePage />);
    expect(await screen.findByRole("heading", { name: "继续" })).toBeTruthy();
    expect(continueRows().map((row) => row.textContent)).toEqual(["▶ Tides · 考问：导读 · 2026-10-24"]);
    expect(screen.getByRole("button", { name: "全部学习会话" })).toBeTruthy();
  });

  it("says in Chinese when the Session to copy or Home can't be loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path === "/api/sessions") return Response.json(homeWith([]));
        throw new TypeError("Failed to fetch");
      }),
    );
    renderInChinese(<HomePage copyFrom="Water cycle" />);

    expect(await screen.findByText("无法载入“Water cycle”来复制：服务器没有响应。")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("复制为新会话");
    cleanup();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderInChinese(<HomePage />);
    expect(await screen.findByText("连接不上 Learn & Grill 服务器。它在运行吗？")).toBeTruthy();
  });
});
