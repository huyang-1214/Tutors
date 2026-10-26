// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { SessionPage } from "./SessionPage";

// The events stream stays silent.
class SilentEventSource {
  onmessage: unknown = null;
  close(): void {}
}

beforeEach(() => vi.stubGlobal("EventSource", SilentEventSource));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const unstarted: SessionView = {
  session: {
    id: "Water cycle",
    title: "Water cycle",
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

const renderPageInChinese = () => renderInChinese(<SessionPage sessionId="Water cycle" />);

describe("the Grill Session page in Chinese", () => {
  it("says the server didn't respond, with the way back home", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderPageInChinese();

    expect(await screen.findByText("服务器没有响应。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "← 返回考问首页" })).toBeTruthy();
  });

  it("says it is reading the documents until the first busy message comes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) => (path.endsWith("/commands") ? new Promise(() => {}) : Response.json(unstarted))),
    );
    renderPageInChinese();

    expect((await screen.findByText(/^⏳/)).textContent).toBe("⏳ 正在阅读文档…（通常需要 20–30 秒）");
  });

  it("says Claude couldn't read the documents, with Retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ ...unstarted, error: { command: { type: "start" }, message: "Claude is down." } }),
      ),
    );
    renderPageInChinese();

    expect(await screen.findByText("Claude 没能读取文档：Claude is down.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "重试" })).toBeTruthy();
  });

  // A Session begun in Learn, whose translation failed there: Grill still opens at its Briefing.
  it("starts Grill even while a failed translation is shown", async () => {
    const fetch = vi.fn((path: string) =>
      path.endsWith("/commands")
        ? new Promise(() => {})
        : Response.json({
            ...unstarted,
            error: { command: { type: "translateSession" }, message: "没能翻译导读。" },
          }),
    );
    vi.stubGlobal("fetch", fetch);
    renderPageInChinese();

    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/commands$/), expect.anything()));
    const [, init] = fetch.mock.calls.find(([path]) => path.endsWith("/commands")) as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ type: "start" });
    expect(screen.queryByText(/没能读取文档/)).toBeNull();
  });
});
