// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionView } from "../../shared/schemas";
import { modeButtonPath, type Route } from "./router";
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

// A fetch whose answers the test gives, in any order: `answer(path, view)` answers the request to that path,
// `fail(path)` fails it as a dropped connection would.
function heldFetch() {
  const held = new Map<string, { resolve: (response: Response) => void; reject: (error: unknown) => void }>();
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string) => new Promise<Response>((resolve, reject) => held.set(path, { resolve, reject }))),
  );
  const take = (ending: string) => {
    const path = [...held.keys()].find((each) => each.endsWith(ending));
    if (path === undefined) throw new Error(`Nothing asked of ${ending}`);
    const request = held.get(path)!;
    held.delete(path);
    return request;
  };
  return {
    answer: (ending: string, view: SessionView) =>
      take(ending).resolve(new Response(JSON.stringify(view), { status: 200 })),
    fail: (ending: string) => take(ending).reject(new TypeError("Failed to fetch")),
  };
}

const fromHome: Route = { page: "home", mode: null };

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

  it("keeps a view from the stream when a command's answer comes after it", async () => {
    const server = heldFetch();
    const { result } = renderHook(() => useSession("Water cycle", "grill"));
    await act(async () => server.answer("/Water%20cycle", viewTitled("Loaded")));

    let sending: Promise<SessionView | null> = Promise.resolve(null);
    act(() => {
      sending = result.current.send({ type: "renameSession", title: "Mine" });
    });
    act(() => TestEventSource.last!.send(viewTitled("Renamed in another tab")));
    await act(async () => server.answer("/commands", viewTitled("Mine")));

    expect((await sending)?.session.title).toBe("Mine");
    expect(result.current.view?.session.title).toBe("Renamed in another tab");
  });

  it("shows a command's answer when nothing has come on the stream since it was sent", async () => {
    const server = heldFetch();
    const { result } = renderHook(() => useSession("Water cycle", "grill"));
    act(() => TestEventSource.last!.send(viewTitled("Streamed")));

    act(() => void result.current.send({ type: "renameSession", title: "Mine" }));
    await act(async () => server.answer("/commands", viewTitled("Mine")));

    expect(result.current.view?.session.title).toBe("Mine");
  });

  it("shows no problem and keeps the Session remembered when the first load fails after the stream has a view", async () => {
    const server = heldFetch();
    const { result } = renderHook(() => useSession("Water cycle", "grill"));

    act(() => TestEventSource.last!.send(viewTitled("Streamed")));
    await act(async () => server.fail("/Water%20cycle"));

    expect(result.current.loadError).toBeNull();
    expect(result.current.view?.session.title).toBe("Streamed");
    expect(modeButtonPath("grill", fromHome)).toBe("/sessions/Water%20cycle/grill");
  });

  it("shows the problem when the first load fails and nothing has come on the stream", async () => {
    const server = heldFetch();
    const { result } = renderHook(() => useSession("Water cycle", "grill"));

    await act(async () => server.fail("/Water%20cycle"));

    expect(result.current.loadError).toBe("The server didn't respond.");
  });

  it("shows the first load when nothing has come on the stream yet", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(viewTitled("Loaded")), { status: 200 })));
    const { result } = renderHook(() => useSession("Water cycle", "grill"));

    await vi.waitFor(() => expect(result.current.view?.session.title).toBe("Loaded"));
  });
});
