// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, SessionCommand, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { AppNavigator } from "./AppNavigator";
import { LevelBar, LevelTag, VerdictBadge } from "./levels";
import { SessionTopBar } from "./SessionTopBar";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const session: Session = {
  id: "Water cycle",
  title: "Water cycle",
  createdAt: "2026-10-24T10:00:00.000Z",
  updatedAt: "2026-10-24T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "Focus on rain.",
  files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
  briefing: { summary: "Water moves between sea, sky and land." },
  ideas: [],
  glossary: [],
  notes: [],
};

// A send the test settles when it chooses, as when the server queues the command behind Claude's work. It settles
// with no view, as when the server refused the command or didn't respond.
function heldSend() {
  const sent: SessionCommand[] = [];
  const settle: Array<() => void> = [];
  const send = (command: SessionCommand): Promise<SessionView | null> => {
    sent.push(command);
    return new Promise((resolve) => settle.push(() => resolve(null)));
  };
  return { sent, settle, send };
}

const modelSelect = (): HTMLSelectElement => screen.getByRole("combobox", { name: "Model" });

describe("the model select", () => {
  it("shows the chosen model at once while the switch waits its turn on the server", async () => {
    const { sent, settle, send } = heldSend();
    const { rerender } = render(
      <SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={send} />,
    );
    expect(modelSelect().value).toBe("claude-opus-5-5");
    expect([...modelSelect().options].map((option) => option.textContent)).toEqual([
      "Opus 5.5",
      "Sonnet 5.5",
      "Fable 5.1",
    ]);

    await userEvent.setup().selectOptions(modelSelect(), "Sonnet 5.5");

    expect(sent).toEqual([{ type: "setModel", model: "claude-sonnet-5-5" }]);
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
    // A view published while Claude is still working carries the old model.
    rerender(<SessionTopBar mode="grill" session={{ ...session }} busy={null} subtitle="Round 1" send={send} />);
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
    rerender(
      <SessionTopBar
        mode="grill"
        session={{ ...session, model: "claude-sonnet-5-5" }}
        busy={null}
        subtitle="Round 1"
        send={send}
      />,
    );
    await act(async () => settle[0]?.());
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
  });

  it("goes back to the Session's model when the switch doesn't reach the server", async () => {
    const { settle, send } = heldSend();
    render(<SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={send} />);

    await userEvent.setup().selectOptions(modelSelect(), "Sonnet 5.5");
    await act(async () => settle[0]?.());

    expect(modelSelect().value).toBe("claude-opus-5-5");
  });

  it("keeps showing the latest choice when an earlier switch lands", async () => {
    const { sent, settle, send } = heldSend();
    render(<SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={send} />);
    const user = userEvent.setup();

    await user.selectOptions(modelSelect(), "Sonnet 5.5");
    await user.selectOptions(modelSelect(), "Opus 5.5");
    await user.selectOptions(modelSelect(), "Sonnet 5.5");
    await act(async () => settle[0]?.());

    expect(sent).toEqual([
      { type: "setModel", model: "claude-sonnet-5-5" },
      { type: "setModel", model: "claude-opus-5-5" },
      { type: "setModel", model: "claude-sonnet-5-5" },
    ]);
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
  });
});

describe("the theme toggle", () => {
  it("starts light, switches every toggle to dark and remembers it", async () => {
    render(
      <>
        <AppNavigator />
        <SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={heldSend().send} />
      </>,
    );
    screen.getByRole("button", { name: "🌙 Dark mode" });

    await userEvent.setup().click(screen.getByRole("button", { name: "🌙" }));

    screen.getByRole("button", { name: "☀️" });
    screen.getByRole("button", { name: "☀️ Light mode" });
    expect(localStorage.getItem("grill-tutor-dark-mode")).toBe("true");
  });
});

describe("the top bar", () => {
  it("leads home, shows the title with its Directions, and has no End button", () => {
    render(<SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={heldSend().send} />);

    expect(screen.getByRole("button", { name: "← Grill" }).title).toBe("Back to Grill");
    expect(screen.getByText("Water cycle").title).toBe("Directions: Focus on rain.");
    expect(screen.queryByRole("button", { name: /End/ })).toBeNull();
  });

  it("opens the Copy form for this Session, after the screen's buttons, the Mode switch and Start over", async () => {
    render(
      <SessionTopBar
        mode="grill"
        session={session}
        busy={null}
        subtitle="Round 1"
        send={heldSend().send}
        startOver={<button type="button">↺ Start over</button>}
      >
        <button type="button">📝 Summary so far</button>
      </SessionTopBar>,
    );
    const actions = [...document.querySelectorAll(".top-bar-actions > *")].map((element) => element.textContent);
    expect(actions.slice(0, 5)).toEqual([
      "📝 Summary so far",
      "📘 Learn",
      "↺ Start over",
      "⧉ Copy as new session",
      "Opus 5.5Sonnet 5.5Fable 5.1",
    ]);

    await userEvent.setup().click(screen.getByRole("button", { name: "⧉ Copy as new session" }));

    expect(location.pathname + location.search).toBe("/?copyFrom=Water%20cycle");
    history.replaceState(null, "", "/");
  });

  it("switches to the Session's Learn page", async () => {
    render(<SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={heldSend().send} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "📘 Learn" }));

    expect(location.pathname).toBe("/sessions/Water%20cycle");
    history.replaceState(null, "", "/");
  });

  it("in Learn, leads to the Learn page, switches to Grill, and copies on Home", async () => {
    render(<SessionTopBar mode="learn" session={session} busy={null} subtitle="Lesson" send={heldSend().send} />);
    const user = userEvent.setup();

    expect(screen.getByRole("button", { name: "← Learn" }).title).toBe("Back to Learn");
    await user.click(screen.getByRole("button", { name: "🔥 Grill" }));
    expect(location.pathname).toBe("/sessions/Water%20cycle/grill");
    await user.click(screen.getByRole("button", { name: "⧉ Copy as new session" }));
    expect(location.pathname + location.search).toBe("/?copyFrom=Water%20cycle");
    await user.click(screen.getByRole("button", { name: "← Learn" }));
    expect(location.pathname).toBe("/learn");
    history.replaceState(null, "", "/");
  });
});

const renamedView: SessionView = { session, grill: null, learn: null, translation: null, busy: null, error: null };

// `reply` is what the server sends back: the view as renamed, or null when it refused or didn't respond.
function renderBar(busy: SessionView["busy"] = null, reply: () => SessionView | null = () => renamedView) {
  const sent: SessionCommand[] = [];
  const send = vi.fn(async (command: SessionCommand) => {
    sent.push(command);
    return reply();
  });
  render(<SessionTopBar mode="grill" session={session} busy={busy} subtitle="Round 1" send={send} />);
  return { user: userEvent.setup(), sent };
}

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("✏ Rename", () => {
  it("names the folder that keeps its name", () => {
    renderBar();

    expect(button("✏ Rename").title).toBe("Change the name shown in the app; the folder keeps its name (Water cycle)");
  });

  it("sends the new title and closes once the server takes it", async () => {
    const { user, sent } = renderBar();

    await user.click(button("✏ Rename"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.value).toBe("Water cycle");
    expect(input.maxLength).toBe(60);
    await user.clear(input);
    await user.type(input, "Rain and rivers");
    await user.click(button("Save"));

    expect(sent).toEqual([{ type: "renameSession", title: "Rain and rivers" }]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("sends nothing when the title is unchanged", async () => {
    const { user, sent } = renderBar();

    await user.click(button("✏ Rename"));
    await user.type(screen.getByRole("textbox"), " {Enter}");

    expect(sent).toEqual([]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("cancels on Escape or Cancel", async () => {
    const { user, sent } = renderBar();

    await user.click(button("✏ Rename"));
    await user.type(screen.getByRole("textbox"), " again{Escape}");
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(button("✏ Rename"));
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Water cycle");
    await user.click(button("Cancel"));

    expect(sent).toEqual([]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps the input open when the server refuses the title", async () => {
    const { user } = renderBar(null, () => null);

    await user.click(button("✏ Rename"));
    await user.type(screen.getByRole("textbox"), " again{Enter}");

    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Water cycle again");
  });

  it("can't save a blank title, or while Claude is busy", async () => {
    const { user } = renderBar();
    await user.click(button("✏ Rename"));
    await user.clear(screen.getByRole("textbox"));
    expect(button("Save").disabled).toBe(true);
    cleanup();

    const busy = renderBar({ command: { type: "nextRound" }, message: "Building the next round…" });
    await busy.user.click(button("✏ Rename"));
    expect(button("Save").disabled).toBe(true);
  });
});

describe("✏ Directions", () => {
  it("sits by ✏ Rename and opens an editor holding the current Directions", async () => {
    const { user } = renderBar();
    const rename = button("✏ Rename");
    const directions = button("✏ Directions");

    expect(rename.nextElementSibling).toBe(directions);
    expect(directions.title).toBe("Change what Claude focuses on from now on; what's already written stays as it is");
    await user.click(directions);

    const dialog = screen.getByRole("dialog", { name: "Directions" });
    expect(dialog.textContent).toContain(
      "What to focus on, why, and how deep. Claude follows them in everything it writes from now on, in Learn and Grill; what's already written stays as it is.",
    );
    const editor = screen.getByRole("textbox", { name: "Directions" }) as HTMLTextAreaElement;
    expect(editor.value).toBe("Focus on rain.");
    expect(editor.maxLength).toBe(2000);
  });

  it("saves on Save, with no confirmation, and closes once the server takes it", async () => {
    const { user, sent } = renderBar();

    await user.click(button("✏ Directions"));
    const editor = screen.getByRole("textbox", { name: "Directions" });
    await user.clear(editor);
    await user.type(editor, "Focus on rivers.");
    await user.click(button("Save"));

    expect(sent).toEqual([{ type: "setDirections", directions: "Focus on rivers." }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends nothing when the Directions are unchanged, or on Cancel", async () => {
    const { user, sent } = renderBar();

    await user.click(button("✏ Directions"));
    await user.type(screen.getByRole("textbox", { name: "Directions" }), "  ");
    await user.click(button("Save"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(button("✏ Directions"));
    await user.type(screen.getByRole("textbox", { name: "Directions" }), " Rivers too.");
    await user.click(button("Cancel"));

    expect(sent).toEqual([]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays open with the text when the server refuses it, and can't save while Claude is busy", async () => {
    const refused = renderBar(null, () => null);
    await refused.user.click(button("✏ Directions"));
    await refused.user.type(screen.getByRole("textbox", { name: "Directions" }), " Rivers too.");
    await refused.user.click(button("Save"));
    expect((screen.getByRole("textbox", { name: "Directions" }) as HTMLTextAreaElement).value).toBe(
      "Focus on rain. Rivers too.",
    );
    cleanup();

    const busy = renderBar({ command: { type: "nextRound" }, message: "Building the next round…" });
    await busy.user.click(button("✏ Directions"));
    expect(button("Save").disabled).toBe(true);
  });
});

describe("the top bar in Chinese", () => {
  it("shows its buttons, titles, model select and rename form in Chinese", async () => {
    renderInChinese(
      <SessionTopBar
        mode="learn"
        session={{ ...session, directions: "" }}
        busy={null}
        subtitle="导读"
        send={heldSend().send}
      />,
    );
    const user = userEvent.setup();

    expect(screen.getByRole("button", { name: "← 学习" }).title).toBe("返回学习");
    expect(screen.getByText("Water cycle").title).toBe("学习方向：（无）");
    expect(screen.getByRole("button", { name: "🔥 考问" }).title).toBe("考问：不断提问，直到你真正理解");
    expect(screen.getByRole("button", { name: "⧉ 复制为新会话" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "模型" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🌙" }).title).toBe("深色模式");
    expect(screen.getByRole("button", { name: "✏ 重命名" }).title).toBe(
      "更改应用中显示的名称；文件夹名称不变（Water cycle）",
    );

    await user.click(screen.getByRole("button", { name: "✏ 重命名" }));
    expect(screen.getByRole("textbox", { name: "会话标题" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "保存" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
  });

  it("edits the Directions in Chinese", async () => {
    renderInChinese(
      <SessionTopBar mode="learn" session={session} busy={null} subtitle="导读" send={heldSend().send} />,
    );
    const user = userEvent.setup();

    const directions = screen.getByRole("button", { name: "✏ 学习方向" });
    expect(directions.title).toBe("修改 Claude 此后侧重的内容；已写好的内容保持不变");
    await user.click(directions);

    const dialog = screen.getByRole("dialog", { name: "学习方向" });
    expect(dialog.textContent).toContain(
      "侧重什么、为什么、学到多深。此后 Claude 在学习和考问中写的所有内容都会遵循它；已写好的内容保持不变。",
    );
    expect((screen.getByRole("textbox", { name: "学习方向" }) as HTMLTextAreaElement).value).toBe("Focus on rain.");
    expect(screen.getByRole("button", { name: "保存" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
  });

  it("names the Levels and Verdicts in Chinese", () => {
    renderInChinese(
      <>
        <LevelTag level={2} />
        <LevelBar level={3} />
        <VerdictBadge verdict="partial" />
      </>,
    );

    expect(screen.getByText("解释")).toBeTruthy();
    expect(document.querySelector(".level-bar")?.getAttribute("title")).toBe("第 3 级：应用");
    expect(screen.getByText("部分正确")).toBeTruthy();
  });
});
