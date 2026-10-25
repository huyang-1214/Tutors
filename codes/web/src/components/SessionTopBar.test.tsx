// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Session, SessionCommand } from "../../../shared/schemas";
import { AppNavigator } from "./AppNavigator";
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

// A send the test settles when it chooses, as when the server queues the command behind Claude's work.
function heldSend() {
  const sent: SessionCommand[] = [];
  const settle: Array<() => void> = [];
  const send = (command: SessionCommand): Promise<void> => {
    sent.push(command);
    return new Promise((resolve) => settle.push(resolve));
  };
  return { sent, settle, send };
}

const modelSelect = (): HTMLSelectElement => screen.getByRole("combobox", { name: "Model" });

describe("the model select", () => {
  it("shows the chosen model at once while the switch waits its turn on the server", async () => {
    const { sent, settle, send } = heldSend();
    const { rerender } = render(<SessionTopBar session={session} subtitle="Round 1" send={send} />);
    expect(modelSelect().value).toBe("claude-opus-5-5");
    expect([...modelSelect().options].map((option) => option.textContent)).toEqual(["Opus 5.5", "Sonnet 5.5"]);

    await userEvent.setup().selectOptions(modelSelect(), "Sonnet 5.5");

    expect(sent).toEqual([{ type: "setModel", model: "claude-sonnet-5-5" }]);
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
    // A view published while Claude is still working carries the old model.
    rerender(<SessionTopBar session={{ ...session }} subtitle="Round 1" send={send} />);
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
    rerender(<SessionTopBar session={{ ...session, model: "claude-sonnet-5-5" }} subtitle="Round 1" send={send} />);
    await act(async () => settle[0]?.());
    expect(modelSelect().value).toBe("claude-sonnet-5-5");
  });

  it("goes back to the Session's model when the switch doesn't reach the server", async () => {
    const { settle, send } = heldSend();
    render(<SessionTopBar session={session} subtitle="Round 1" send={send} />);

    await userEvent.setup().selectOptions(modelSelect(), "Sonnet 5.5");
    await act(async () => settle[0]?.());

    expect(modelSelect().value).toBe("claude-opus-5-5");
  });

  it("keeps showing the latest choice when an earlier switch lands", async () => {
    const { sent, settle, send } = heldSend();
    render(<SessionTopBar session={session} subtitle="Round 1" send={send} />);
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
        <SessionTopBar session={session} subtitle="Round 1" send={heldSend().send} />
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
    render(<SessionTopBar session={session} subtitle="Round 1" send={heldSend().send} />);

    expect(screen.getByRole("button", { name: "← Grill" }).title).toBe("Back to Grill home");
    expect(screen.getByText("Water cycle").title).toBe("🔒 Directions: Focus on rain.");
    expect(screen.queryByRole("button", { name: /End/ })).toBeNull();
  });
});
