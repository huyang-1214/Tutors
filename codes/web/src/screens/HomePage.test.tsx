// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
