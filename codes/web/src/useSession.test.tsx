// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionView } from "../../shared/schemas";
import { useSession } from "./useSession";

// The events stream, sent to by the test.
class TestEventSource {
  static last: TestEventSource | undefined;
  onmessage: ((message: MessageEvent<string>) => void) | null = null;
  constructor() {
    TestEventSource.last = this;
  }
  close(): void {}
  send(view: SessionView): void {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify({ type: "view", view }) }));
  }
}

beforeEach(() => vi.stubGlobal("EventSource", TestEventSource));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const viewTitled = (title: string): SessionView => ({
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
  learn: null,
  translation: null,
  busy: null,
  error: null,
});

describe("a Session kept live", () => {
  it("keeps a view from the stream when the first load answers after it", async () => {
    let answer: (view: SessionView) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answer = (view) => resolve(new Response(JSON.stringify(view), { status: 200 }));
          }),
      ),
    );
    const { result } = renderHook(() => useSession("Water cycle", "grill"));

    act(() => TestEventSource.last!.send(viewTitled("Newer")));
    await act(async () => answer(viewTitled("Older")));
    await act(async () => {});

    expect(result.current.view?.session.title).toBe("Newer");
  });

  it("shows the first load when nothing has come on the stream yet", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(viewTitled("Loaded")), { status: 200 })));
    const { result } = renderHook(() => useSession("Water cycle", "grill"));

    await vi.waitFor(() => expect(result.current.view?.session.title).toBe("Loaded"));
  });
});
