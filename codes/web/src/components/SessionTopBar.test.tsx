// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionCommand, SessionView } from "../../../shared/schemas";
import { SessionTopBar } from "./SessionTopBar";

afterEach(cleanup);

function viewWith(title: string, busy: SessionView["busy"] = null): SessionView {
  return {
    session: {
      id: "Water cycle",
      title,
      createdAt: "2026-10-24T10:00:00.000Z",
      updatedAt: "2026-10-24T10:00:00.000Z",
      model: "claude-opus-5-5",
      directions: "",
      files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
      ideas: [],
      glossary: [],
      notes: [],
    },
    grill: null,
    busy,
    error: null,
  };
}

// `reply` is what the server sends back: the view as renamed, or null when it refused or didn't respond.
function renderBar(view: SessionView, reply: (command: SessionCommand) => SessionView | null = () => view) {
  const sent: SessionCommand[] = [];
  const send = vi.fn(async (command: SessionCommand) => {
    sent.push(command);
    return reply(command);
  });
  render(<SessionTopBar view={view} send={send} subtitle="Round 1" />);
  return { user: userEvent.setup(), sent };
}

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("✏ Rename", () => {
  it("names the folder that keeps its name", () => {
    renderBar(viewWith("Water cycle"));

    expect(button("✏ Rename").title).toBe("Change the name shown in the app; the folder keeps its name (Water cycle)");
  });

  it("sends the new title and closes once the server takes it", async () => {
    const { user, sent } = renderBar(viewWith("Water cycle"));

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
    const { user, sent } = renderBar(viewWith("Water cycle"));

    await user.click(button("✏ Rename"));
    await user.type(screen.getByRole("textbox"), " {Enter}");

    expect(sent).toEqual([]);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("cancels on Escape or Cancel", async () => {
    const { user, sent } = renderBar(viewWith("Water cycle"));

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
    const { user } = renderBar(viewWith("Water cycle"), () => null);

    await user.click(button("✏ Rename"));
    await user.type(screen.getByRole("textbox"), " again{Enter}");

    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Water cycle again");
  });

  it("can't save a blank title, or while Claude is busy", async () => {
    const { user } = renderBar(viewWith("Water cycle"));
    await user.click(button("✏ Rename"));
    await user.clear(screen.getByRole("textbox"));
    expect(button("Save").disabled).toBe(true);
    cleanup();

    const busy = renderBar(
      viewWith("Water cycle", { command: { type: "nextRound" }, message: "Building the next round…" }),
    );
    await busy.user.click(button("✏ Rename"));
    expect(button("Save").disabled).toBe(true);
  });
});
