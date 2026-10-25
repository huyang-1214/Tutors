// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteSessionDialog } from "./DeleteSessionDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Call = { url: string; method: string | undefined };

// The server, answering DELETE with `response` (or failing to answer at all when null).
function stubServer(response: Response | null): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      if (response === null) throw new TypeError("Failed to fetch");
      return response;
    }),
  );
  return calls;
}

function renderDialog() {
  const onCancel = vi.fn();
  const onDeleted = vi.fn();
  render(
    <DeleteSessionDialog
      session={{ id: "Water cycle", title: "The water cycle" }}
      sessionsRoot="C:\Study\sessions"
      onCancel={onCancel}
      onDeleted={onDeleted}
    />,
  );
  return { user: userEvent.setup(), onCancel, onDeleted };
}

describe("the Delete dialog", () => {
  it("asks whether to delete the folder too, keeping it by default, with Cancel focused", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog", { name: "Delete “The water cycle”?" });
    expect([...dialog.querySelectorAll("p")].map(({ textContent }) => textContent)).toEqual([
      "Also delete the session folder C:\\Study\\sessions\\Water cycle\\?",
      "Your original files and the conversion cache are never touched.",
    ]);
    expect(screen.getAllByRole("radio").map((radio) => radio.parentElement?.textContent)).toEqual([
      "No, keep the folder. The session leaves the list; ↺ Restore brings it back with all its progress.",
      "Yes, delete the folder and every file in it (copied documents, converted files, answers, summary) plus its Claude conversation. This can't be undone.",
    ]);
    expect(screen.getByRole("radio", { name: /^No, keep the folder/ })).toHaveProperty("checked", true);
    expect(screen.getByText("This can't be undone.").className).toBe("problem");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Remove from list" }).className).toBe("danger-button");
  });

  it("removes the Session from the list, keeping its folder", async () => {
    const calls = stubServer(new Response(null, { status: 204 }));
    const { user, onDeleted } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Remove from list" }));

    expect(calls).toEqual([{ url: "/api/sessions/Water%20cycle?deleteFolder=false", method: "DELETE" }]);
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it("deletes the folder and the Session once Yes is chosen", async () => {
    const calls = stubServer(new Response(null, { status: 204 }));
    const { user, onDeleted } = renderDialog();

    await user.click(screen.getByRole("radio", { name: /^Yes, delete the folder/ }));
    expect(screen.queryByRole("button", { name: "Remove from list" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "🗑 Delete folder and session" }));

    expect(calls).toEqual([{ url: "/api/sessions/Water%20cycle?deleteFolder=true", method: "DELETE" }]);
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it.each<[string, Response | null, string]>([
    [
      "the server's refusal",
      new Response(JSON.stringify({ error: "Session not found." }), { status: 404 }),
      "Session not found.",
    ],
    ["that the server can't be reached", null, "Couldn't reach the server."],
  ])("shows %s and stays open", async (_, response, problem) => {
    stubServer(response);
    const { user, onDeleted } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Remove from list" }));

    expect(screen.getByText(problem).className).toBe("problem");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>]>([
    ["Cancel", (user) => user.click(screen.getByRole("button", { name: "Cancel" }))],
    ["Escape", (user) => user.keyboard("{Escape}")],
    ["a click outside", (user) => user.click(screen.getByRole("dialog").parentElement as HTMLElement)],
  ])("cancels on %s without deleting anything", async (_, cancel) => {
    const calls = stubServer(new Response(null, { status: 204 }));
    const { user, onCancel } = renderDialog();

    await cancel(user);

    expect(onCancel).toHaveBeenCalledOnce();
    expect(calls).toEqual([]);
  });
});
