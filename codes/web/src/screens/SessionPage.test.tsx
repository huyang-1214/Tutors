// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionView } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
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
  busy: null,
  error: null,
};

const renderInChinese = () =>
  render(
    <LanguageProvider initial="zh">
      <SessionPage sessionId="Water cycle" />
    </LanguageProvider>,
  );

describe("the Grill Session page in Chinese", () => {
  it("says the server didn't respond, with the way back home", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderInChinese();

    expect(await screen.findByText("服务器没有响应。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "← 返回考问首页" })).toBeTruthy();
  });

  it("says it is reading the documents until the first busy message comes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) => (path.endsWith("/commands") ? new Promise(() => {}) : Response.json(unstarted))),
    );
    renderInChinese();

    expect((await screen.findByText(/^⏳/)).textContent).toBe("⏳ 正在阅读文档…（通常需要 20–30 秒）");
  });

  it("says Claude couldn't read the documents, with Retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ ...unstarted, error: { command: { type: "start" }, message: "Claude is down." } }),
      ),
    );
    renderInChinese();

    expect(await screen.findByText("Claude 没能读取文档：Claude is down.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "重试" })).toBeTruthy();
  });
});
