// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, SessionCommand, SessionView } from "../../../shared/schemas";
import { AppNavigator } from "./AppNavigator";
import { LanguageProvider } from "../language";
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

    expect(screen.getByRole("button", { name: "← Grill" }).title).toBe("Back to Grill home");
    expect(screen.getByText("Water cycle").title).toBe("🔒 Directions: Focus on rain.");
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

    expect(location.pathname + location.search).toBe("/grill?copyFrom=Water%20cycle");
    history.replaceState(null, "", "/");
  });

  it("switches to the Session's Learn page", async () => {
    render(<SessionTopBar mode="grill" session={session} busy={null} subtitle="Round 1" send={heldSend().send} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "📘 Learn" }));

    expect(location.pathname).toBe("/sessions/Water%20cycle");
    history.replaceState(null, "", "/");
  });

  it("in Learn, leads to the Learn home, switches to Grill, and copies from the Learn home", async () => {
    render(<SessionTopBar mode="learn" session={session} busy={null} subtitle="Lesson" send={heldSend().send} />);
    const user = userEvent.setup();

    expect(screen.getByRole("button", { name: "← Learn" }).title).toBe("Back to Learn home");
    await user.click(screen.getByRole("button", { name: "🔥 Grill" }));
    expect(location.pathname).toBe("/sessions/Water%20cycle/grill");
    await user.click(screen.getByRole("button", { name: "⧉ Copy as new session" }));
    expect(location.pathname + location.search).toBe("/?copyFrom=Water%20cycle");
    await user.click(screen.getByRole("button", { name: "← Learn" }));
    expect(location.pathname).toBe("/");
    history.replaceState(null, "", "/");
  });
});

const renamedView: SessionView = { session, grill: null, learn: null, busy: null, error: null };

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

describe("the top bar in Chinese", () => {
  it("shows its buttons, titles, model select and rename form in Chinese", async () => {
    render(
      <LanguageProvider initial="zh">
        <SessionTopBar
          mode="learn"
          session={{ ...session, directions: "" }}
          busy={null}
          subtitle="导读"
          send={heldSend().send}
        />
      </LanguageProvider>,
    );
    const user = userEvent.setup();

    expect(screen.getByRole("button", { name: "← 学习" }).title).toBe("返回学习首页");
    expect(screen.getByText("Water cycle").title).toBe("🔒 学习方向：（无）");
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

  it("names the Levels and Verdicts in Chinese", () => {
    render(
      <LanguageProvider initial="zh">
        <LevelTag level={2} />
        <LevelBar level={3} />
        <VerdictBadge verdict="partial" />
      </LanguageProvider>,
    );

    expect(screen.getByText("解释")).toBeTruthy();
    expect(document.querySelector(".level-bar")?.getAttribute("title")).toBe("第 3 级：应用");
    expect(screen.getByText("部分正确")).toBeTruthy();
  });
});
