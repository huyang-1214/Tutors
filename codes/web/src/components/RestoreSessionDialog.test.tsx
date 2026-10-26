// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionListItem, SessionView } from "../../../shared/schemas";
import { RestoreSessionDialog } from "./RestoreSessionDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function removed(id: string, fields: Partial<SessionListItem>): SessionListItem {
  return {
    id,
    title: id,
    createdAt: "2026-10-20T12:00:00.000Z",
    updatedAt: "2026-10-24T12:00:00.000Z",
    stage: "active",
    roundCount: 2,
    understoodCount: 1,
    ideaCount: 5,
    lessonsDoneCount: 0,
    modes: ["grill"],
    removedAt: "2026-10-25T09:00:00.000Z",
    ...fields,
  };
}

function viewOf(id: string): SessionView {
  return {
    session: {
      id,
      title: id,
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
    learn: null,
    translation: null,
    busy: null,
    error: null,
  };
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

type Call = { url: string; method: string | undefined; body: unknown };

// The server: lists `list` (or can't), and answers a restore with `restore` (or doesn't answer at all).
function stubServer(list: Response | null, restore: Response | null = null): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method,
        body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      });
      const response = url === "/api/removed-sessions" ? list : restore;
      if (response === null) throw new TypeError("Failed to fetch");
      return response;
    }),
  );
  return calls;
}

function renderDialog() {
  const onClose = vi.fn();
  render(<RestoreSessionDialog mode="grill" sessionsRoot="C:\Study\sessions" onClose={onClose} />);
  return { user: userEvent.setup(), onClose };
}

const rows = (): HTMLElement[] => within(screen.getByRole("list")).getAllByRole("listitem");

describe("the Restore dialog", () => {
  it("lists the removed Sessions with their date and progress, and the way to restore from another folder", async () => {
    stubServer(
      json({
        sessions: [
          removed("Water cycle", {}),
          removed("Tides", {
            stage: "briefing",
            roundCount: 0,
            understoodCount: 0,
            ideaCount: 6,
            updatedAt: "2026-10-22T12:00:00.000Z",
          }),
        ],
      }),
    );
    renderDialog();

    const dialog = screen.getByRole("dialog", { name: "↺ Restore a session" });
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect((await screen.findAllByRole("listitem")).map(({ textContent }) => textContent)).toEqual([
      "📁 Water cycle · 2026-10-24 · 1/5 understoodRestore",
      "📁 Tides · 2026-10-22 · 0/6 understoodRestore",
    ]);
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(within(dialog).getByText(/that aren't in the list:$/).textContent).toBe(
      "Session folders in C:\\Study\\sessions that aren't in the list:",
    );
    expect(within(dialog).getByText(/^Or restore from another folder/).textContent).toBe(
      "Or restore from another folder · e.g. a backup",
    );
    expect(screen.getByPlaceholderText("D:\\backup\\Media granularity")).toBeTruthy();
    expect(
      within(dialog).getByText("It is copied into the sessions folder and continues in a fresh Claude conversation."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "✕" })).toBeTruthy();
  });

  it("says when there is nothing to restore", async () => {
    stubServer(json({ sessions: [] }));
    renderDialog();

    expect(await screen.findByText("None. Deleted folders can't be restored.")).toBeTruthy();
  });

  it("says when the removed Sessions can't be listed", async () => {
    stubServer(null);
    renderDialog();

    expect((await screen.findByText("Couldn't list the removed sessions.")).className).toBe("problem");
  });

  it("restores a removed Session and opens it", async () => {
    const calls = stubServer(json({ sessions: [removed("Water cycle", {})] }), json(viewOf("Water cycle")));
    const { user } = renderDialog();
    await screen.findAllByRole("listitem");

    await user.click(within(rows()[0] as HTMLElement).getByRole("button", { name: "Restore" }));

    expect(calls.at(-1)).toEqual({ url: "/api/restore", method: "POST", body: { sessionId: "Water cycle" } });
    expect(location.pathname).toBe("/sessions/Water%20cycle/grill");
  });

  it("restores from another folder and opens the copy", async () => {
    const calls = stubServer(json({ sessions: [] }), json(viewOf("Media granularity")));
    const { user } = renderDialog();
    await screen.findByText("None. Deleted folders can't be restored.");
    const restoreFromFolder = screen.getByRole("button", { name: "Restore" });
    expect(restoreFromFolder).toHaveProperty("disabled", true);

    await user.type(screen.getByPlaceholderText("D:\\backup\\Media granularity"), "D:\\backup\\Media granularity");
    await user.click(restoreFromFolder);

    expect(calls.at(-1)).toEqual({
      url: "/api/restore",
      method: "POST",
      body: { externalFolder: "D:\\backup\\Media granularity" },
    });
    expect(location.pathname).toBe("/sessions/Media%20granularity/grill");
  });

  it.each<[string, Response | null, string]>([
    [
      "the server's refusal",
      json({ error: "A Session called “Water cycle” already exists in this folder." }, 400),
      "A Session called “Water cycle” already exists in this folder.",
    ],
    ["that the server can't be reached", null, "Couldn't reach the server."],
  ])("shows %s and stays open", async (_, response, problem) => {
    stubServer(json({ sessions: [] }), response);
    const { user, onClose } = renderDialog();
    await screen.findByText("None. Deleted folders can't be restored.");

    await user.type(screen.getByPlaceholderText("D:\\backup\\Media granularity"), "D:\\backup\\Water cycle");
    await user.click(screen.getByRole("button", { name: "Restore" }));

    expect(screen.getByText(problem).className).toBe("problem");
    expect(location.pathname).toBe("/");
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>]>([
    ["✕", (user) => user.click(screen.getByRole("button", { name: "✕" }))],
    ["Escape", (user) => user.keyboard("{Escape}")],
    ["a click outside", (user) => user.click(screen.getByRole("dialog").parentElement as HTMLElement)],
  ])("closes on %s", async (_, close) => {
    stubServer(json({ sessions: [] }));
    const { user, onClose } = renderDialog();
    await screen.findByText("None. Deleted folders can't be restored.");

    await close(user);

    expect(onClose).toHaveBeenCalledOnce();
  });
});
