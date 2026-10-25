// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionsFolderChange, SessionsFolders } from "../../../shared/schemas";
import { ApiError } from "../api";
import { SessionsFolderBar } from "./SessionsFolderBar";

afterEach(cleanup);

const one: SessionsFolders = { folders: ["C:\\Study\\sessions"], currentFolder: "C:\\Study\\sessions" };
const two: SessionsFolders = {
  folders: ["C:\\Study\\sessions", "D:\\Physics"],
  currentFolder: "C:\\Study\\sessions",
};

// `reply` answers each change: the new list, or a refusal.
function renderBar(
  folders: SessionsFolders,
  reply: (change: SessionsFolderChange) => SessionsFolders = (change) => ({
    folders: [...folders.folders, change.folder],
    currentFolder: change.folder,
  }),
  picked: string | null = "E:\\Picked",
) {
  const sent: SessionsFolderChange[] = [];
  const change = vi.fn(async (sentChange: SessionsFolderChange) => {
    sent.push(sentChange);
    return reply(sentChange);
  });
  const browse = vi.fn(async () => picked);
  const onChanged = vi.fn();
  const { container } = render(
    <SessionsFolderBar folders={folders} change={change} browse={browse} onChanged={onChanged} />,
  );
  return { user: userEvent.setup(), sent, browse, onChanged, container };
}

describe("the Sessions folder bar", () => {
  it("only shows a folder the environment fixes, with the reason", () => {
    const { container } = renderBar({
      folders: ["D:\\Managed"],
      currentFolder: "D:\\Managed",
      lockedReason: "set by the SESSIONS_DIR environment variable",
    });

    expect(container.textContent).toBe(
      "📁 Sessions folder: D:\\Managed (set by the SESSIONS_DIR environment variable)",
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("offers no Remove from list for the only folder", () => {
    renderBar(one);

    expect((screen.getByLabelText("📁 Sessions folder:") as HTMLSelectElement).value).toBe("C:\\Study\\sessions");
    expect(screen.queryByRole("button", { name: "Remove from list" })).toBeNull();
  });

  it("opens another listed folder when it is picked", async () => {
    const { user, sent, onChanged } = renderBar(two, (change) => ({ ...two, currentFolder: change.folder }));

    await user.selectOptions(screen.getByLabelText("📁 Sessions folder:"), "D:\\Physics");

    expect(sent).toEqual([{ type: "select", folder: "D:\\Physics" }]);
    expect(onChanged).toHaveBeenCalledWith({ ...two, currentFolder: "D:\\Physics" });
  });

  it("removes the open folder from the list, saying the folder stays on disk", async () => {
    const { user, sent, onChanged } = renderBar(two, () => ({
      folders: ["D:\\Physics"],
      currentFolder: "D:\\Physics",
    }));
    const remove = screen.getByRole("button", { name: "Remove from list" });

    await user.click(remove);

    expect(remove.title).toBe("Forget this folder here; the folder and its Sessions stay on disk");
    expect(sent).toEqual([{ type: "remove", folder: "C:\\Study\\sessions" }]);
    expect(onChanged).toHaveBeenCalledWith({ folders: ["D:\\Physics"], currentFolder: "D:\\Physics" });
  });

  it("adds a browsed folder and opens it", async () => {
    const { user, sent, onChanged } = renderBar(one);

    await user.click(screen.getByRole("button", { name: "＋ Add folder…" }));
    const input = screen.getByPlaceholderText("D:\\Study\\Sessions") as HTMLInputElement;
    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));
    expect(input.value).toBe("E:\\Picked");
    await user.click(screen.getByRole("button", { name: "Add and open" }));

    expect(sent).toEqual([{ type: "add", folder: "E:\\Picked" }]);
    expect(onChanged).toHaveBeenCalledWith({
      folders: ["C:\\Study\\sessions", "E:\\Picked"],
      currentFolder: "E:\\Picked",
    });
    expect(screen.queryByPlaceholderText("D:\\Study\\Sessions")).toBeNull();
  });

  it("keeps the typed path when browsing is cancelled", async () => {
    const { user } = renderBar(one, undefined, null);
    await user.click(screen.getByRole("button", { name: "＋ Add folder…" }));
    const input = screen.getByPlaceholderText("D:\\Study\\Sessions") as HTMLInputElement;
    await user.type(input, "D:\\Typed");

    await user.click(screen.getByRole("button", { name: "📂 Browse…" }));

    expect(input.value).toBe("D:\\Typed");
  });

  it("shows a refusal in red and keeps the form with its path", async () => {
    const { user, onChanged } = renderBar(one, () => {
      throw new ApiError("Give the folder's full path, e.g. D:\\Study\\Sessions");
    });
    await user.click(screen.getByRole("button", { name: "＋ Add folder…" }));
    const input = screen.getByPlaceholderText("D:\\Study\\Sessions") as HTMLInputElement;
    await user.type(input, "Study");

    await user.click(screen.getByRole("button", { name: "Add and open" }));

    const problem = screen.getByText("Give the folder's full path, e.g. D:\\Study\\Sessions");
    expect(problem.className).toBe("problem");
    expect(input.value).toBe("Study");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it.each([
    [
      "Cancel",
      async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Cancel" })),
    ],
    ["Escape", async (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
  ])("closes the add form on %s", async (_, close) => {
    const { user, sent } = renderBar(one);
    await user.click(screen.getByRole("button", { name: "＋ Add folder…" }));
    await user.type(screen.getByPlaceholderText("D:\\Study\\Sessions"), "D:\\Typed");

    await close(user);

    expect(screen.queryByPlaceholderText("D:\\Study\\Sessions")).toBeNull();
    expect(sent).toEqual([]);
  });
});
