// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KeyIdea, SessionCommand, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { BriefingScreen } from "./BriefingScreen";

afterEach(cleanup);

const evaporation: KeyIdea = {
  id: "i1",
  title: "Evaporation",
  description: "The sun turns sea water into vapour.",
  sources: [{ file: "water.pdf", page: 1 }],
};
const rain: KeyIdea = {
  id: "i2",
  title: "Rain",
  description: "Clouds drop water as rain.",
  sources: [{ file: "water.pdf", page: 3 }],
};

function viewWith(ideas: KeyIdea[]): SessionView {
  return {
    session: {
      id: "Water cycle",
      title: "Water cycle",
      createdAt: "2026-10-24T10:00:00.000Z",
      updatedAt: "2026-10-24T10:00:00.000Z",
      model: "claude-opus-5-5",
      directions: "",
      files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
      briefing: { summary: "Water moves between sea, sky and land." },
      ideas,
      glossary: [],
      notes: [],
    },
    grill: { stage: "briefing", sdkSessionId: "c1", ideaProgress: [], rounds: [], sideQuestions: [] },
    learn: null,
    translation: null,
    busy: null,
    error: null,
  };
}

// The view on screen stays as given; `reached` says whether each command gets to the server.
function renderBriefing(ideas: KeyIdea[], reached = () => true) {
  const sent: SessionCommand[] = [];
  const send = vi.fn(async (command: SessionCommand) => {
    sent.push(command);
    return reached() ? viewWith(ideas) : null;
  });
  render(<BriefingScreen mode="grill" view={viewWith(ideas)} send={send} />);
  return { user: userEvent.setup(), sent };
}

describe("the Briefing's Key ideas", () => {
  it("saves a reworded idea when its title is left", async () => {
    const { user, sent } = renderBriefing([evaporation, rain]);

    await user.click(screen.getByText("Rain"));
    const title = screen.getByLabelText("Idea title");
    await user.clear(title);
    await user.type(title, "Rainfall");
    await user.tab();

    expect(sent).toEqual([
      {
        type: "updateBriefing",
        ideas: [
          { id: "i1", title: "Evaporation", description: "The sun turns sea water into vapour." },
          { id: "i2", title: "Rainfall", description: "Clouds drop water as rain." },
        ],
      },
    ]);
  });

  it("sends a save again when the last one didn't reach the server", async () => {
    const results = [false, true];
    const { user, sent } = renderBriefing([evaporation, rain], () => results.shift() ?? true);

    await user.click(screen.getByText("Rain"));
    await user.type(screen.getByLabelText("Idea title"), "fall");
    await user.tab();
    await user.click(screen.getByText("Rainfall"));
    await user.tab();

    const save = {
      type: "updateBriefing",
      ideas: [
        { id: "i1", title: "Evaporation", description: "The sun turns sea water into vapour." },
        { id: "i2", title: "Rainfall", description: "Clouds drop water as rain." },
      ],
    };
    expect(sent).toEqual([save, save]);
  });

  it("saves nothing when an idea is left unchanged", async () => {
    const { user, sent } = renderBriefing([evaporation, rain]);

    await user.click(screen.getByText("Rain"));
    await user.tab();

    expect(sent).toEqual([]);
  });

  it("saves the remaining ideas when one is removed, and never lets the last one go", async () => {
    const { user, sent } = renderBriefing([evaporation, rain]);

    const [removeFirst] = screen.getAllByRole("button", { name: "remove" });
    await user.click(removeFirst!);

    expect(sent).toEqual([
      { type: "updateBriefing", ideas: [{ id: "i2", title: "Rain", description: "Clouds drop water as rain." }] },
    ]);
    const [removeLast] = screen.getAllByRole("button", { name: "remove" });
    expect((removeLast as HTMLButtonElement).disabled).toBe(true);
    expect(removeLast?.title).toBe("Keep at least one idea");
  });

  it("saves the idea being edited before removing another", async () => {
    const { user, sent } = renderBriefing([evaporation, rain]);

    await user.click(screen.getByText("Evaporation"));
    await user.type(screen.getByLabelText("Idea title"), "!");
    const [, removeRain] = screen.getAllByRole("button", { name: "remove" });
    await user.click(removeRain!);

    const renamed = { id: "i1", title: "Evaporation!", description: "The sun turns sea water into vapour." };
    expect(sent).toEqual([
      {
        type: "updateBriefing",
        ideas: [renamed, { id: "i2", title: "Rain", description: "Clouds drop water as rain." }],
      },
      { type: "updateBriefing", ideas: [renamed] },
    ]);
  });

  it("adds an idea, saving it once it has a title and leaving out a blank one", async () => {
    const { user, sent } = renderBriefing([evaporation]);

    await user.click(screen.getByRole("button", { name: "＋ Add idea" }));
    await user.keyboard("Snow");
    await user.tab();
    await user.click(screen.getByRole("button", { name: "＋ Add idea" }));
    await user.tab();

    expect(sent).toEqual([
      {
        type: "updateBriefing",
        ideas: [
          { id: "i1", title: "Evaporation", description: "The sun turns sea water into vapour." },
          { title: "Snow", description: "" },
        ],
      },
    ]);
  });

  it("says where each idea's sources stand", () => {
    renderBriefing([
      evaporation,
      { id: "i6", title: "Snow", description: "Cold clouds drop snow.", sources: [], addedByYou: true },
      {
        id: "i7",
        title: "Volcanoes",
        description: "Volcanoes make it rain.",
        sources: [],
        addedByYou: true,
        notInDocuments: true,
      },
    ]);

    expect(screen.getByText("📄 water, p.1")).toBeTruthy();
    expect(screen.getByText("Sources are looked up when you start.")).toBeTruthy();
    expect(screen.getByText("Not found in the documents. Keep it (Start again) or remove it.")).toBeTruthy();
  });

  it("starts Round 1 after saving the idea being edited", async () => {
    const { user, sent } = renderBriefing([evaporation]);

    await user.click(screen.getByText("Evaporation"));
    await user.type(screen.getByLabelText("Idea title"), "!");
    await user.click(screen.getByRole("button", { name: "Start Round 1 →" }));

    expect(sent).toEqual([
      {
        type: "updateBriefing",
        ideas: [{ id: "i1", title: "Evaporation!", description: "The sun turns sea water into vapour." }],
      },
      { type: "acceptBriefing" },
    ]);
  });

  it("doesn't start while the edits can't be saved, and starts once they are", async () => {
    const results = [false, false, true, true];
    const { user, sent } = renderBriefing([evaporation], () => results.shift() ?? true);
    const save = {
      type: "updateBriefing",
      ideas: [{ id: "i1", title: "Evaporation!", description: "The sun turns sea water into vapour." }],
    };

    await user.click(screen.getByText("Evaporation"));
    await user.type(screen.getByLabelText("Idea title"), "!");
    await user.click(screen.getByRole("button", { name: "Start Round 1 →" }));
    expect(sent).toEqual([save, save]);

    await user.click(screen.getByRole("button", { name: "Start Round 1 →" }));
    expect(sent).toEqual([save, save, save, { type: "acceptBriefing" }]);
  });
});

describe("the Briefing summary", () => {
  it("can be said again, simpler", async () => {
    const { user, sent } = renderBriefing([evaporation]);

    await user.click(screen.getByRole("button", { name: "Say that again, simpler" }));

    expect(sent).toEqual([{ type: "simplify", target: { kind: "briefing" } }]);
  });
});

describe("the Briefing in Chinese", () => {
  const notFound: KeyIdea = { id: "i3", title: "Snow", description: "Ice falls.", sources: [], notInDocuments: true };

  function renderBriefingInChinese(mode: "grill" | "learn", view: SessionView) {
    const sent: SessionCommand[] = [];
    const send = vi.fn(async (command: SessionCommand) => {
      sent.push(command);
      return view;
    });
    renderInChinese(<BriefingScreen mode={mode} view={view} send={send} />);
    return { user: userEvent.setup(), sent };
  }

  it("shows the editable Briefing, its top bar and its error in Chinese", async () => {
    const view = viewWith([evaporation, notFound]);
    const { user } = renderBriefingInChinese("grill", {
      ...view,
      grill: { ...view.grill!, sideQuestions: [{ question: "Why?", answer: "Because." }] },
      error: { command: { type: "acceptBriefing" }, message: "Claude is down." },
    });

    expect(screen.getByRole("heading", { name: "导读" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "关键概念（2）" })).toBeTruthy();
    expect(
      screen.getByText("点击概念即可编辑；也可以添加或移除概念。考问会就每个概念向你提问，直到你理解为止。"),
    ).toBeTruthy();
    expect(screen.getByText("📄 water，第 1 页")).toBeTruthy();
    expect(screen.getByText("在文档中没有找到。可以保留它（再点一次开始），或者把它移除。")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "术语表" })).toBeTruthy();
    expect(screen.getByText("还没有术语。遇到专业词汇时，Claude 会添加进来。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "说得再简单点" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "＋ 添加概念" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "开始第 1 轮 →" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "重试" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "← 考问" }).title).toBe("返回考问");
    expect(screen.getByRole("button", { name: "📘 学习" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "⧉ 复制为新会话" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "✏ 重命名" })).toBeTruthy();
    expect(screen.getByText(/· 导读$/)).toBeTruthy();

    await user.click(screen.getByText("Evaporation"));
    expect(screen.getByLabelText("概念标题")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "↺ 重新开始" }));
    expect(screen.getByRole("dialog", { name: "↺ 重新开始考问？" })).toBeTruthy();
    expect(screen.getByText("保留：")).toBeTruthy();
  });

  it("shows the locked Briefing in Learn in Chinese", () => {
    const view = viewWith([evaporation]);
    renderBriefingInChinese("learn", {
      ...view,
      grill: { ...view.grill!, stage: "active" },
      learn: { stage: "briefing", lessons: [], sideQuestions: [] },
    });

    expect(screen.getByText("🔒 另一个模式已经开始，这些关键概念已锁定。学习会用一节短课讲解每个概念。")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "＋ 添加概念" })).toBeNull();
    expect(screen.getByRole("button", { name: "开始学习 →" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "← 学习" }).title).toBe("返回学习");
    expect(screen.getByRole("button", { name: "🔥 考问" })).toBeTruthy();
  });
});
