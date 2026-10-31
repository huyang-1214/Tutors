import { describe, expect, it } from "vitest";
import { createFakePageRenderer } from "./fakePageRenderer";

describe("the fake PageRenderer", () => {
  const notion = "https://x.notion.site/Guide-1";
  const pages = {
    [notion]: { html: "<html><head><title>Guide</title></head><body><p>Rendered text</p></body></html>" },
    "https://x.notion.site/old": {
      html: "<title>Moved</title>",
      finalUrl: "https://x.notion.site/New-2",
    },
    "https://x.notion.site/slow": { problem: { kind: "timeout" as const, seconds: 30 } },
  };

  it("renders an address from its table, with its title and final address", async () => {
    const session = createFakePageRenderer({ pages }).session();
    expect(await session.render(notion)).toEqual({
      finalUrl: notion,
      html: pages[notion]!.html,
      title: "Guide",
    });
    expect(await session.render("https://x.notion.site/old")).toEqual({
      finalUrl: "https://x.notion.site/New-2",
      html: "<title>Moved</title>",
      title: "Moved",
    });
  });

  it("gives a page's problem, 404 for an address not in the table, and refuses what the rules refuse", async () => {
    const renderer = createFakePageRenderer({ pages, addresses: { "metadata.example": ["169.254.169.254"] } });
    const session = renderer.session();
    expect(await session.render("https://x.notion.site/slow")).toEqual({ problem: { kind: "timeout", seconds: 30 } });
    expect(await session.render("https://x.notion.site/missing")).toEqual({ problem: { kind: "status", status: 404 } });
    expect(await session.render("http://localhost:4317/")).toEqual({ problem: { kind: "thisComputer" } });
    expect(await session.render("http://metadata.example/")).toEqual({ problem: { kind: "linkLocal" } });
    expect(renderer.renders).toEqual(["https://x.notion.site/slow", "https://x.notion.site/missing"]);
  });

  it("says no browser was found when switched to unavailable", async () => {
    const renderer = createFakePageRenderer({ pages });
    renderer.unavailable = true;
    expect(await renderer.session().render(notion)).toEqual({ unavailable: true });
    expect(renderer.renders).toEqual([]);
  });

  it("launches a browser per session on its first render, until the session is closed", async () => {
    const renderer = createFakePageRenderer({ pages });
    const first = renderer.session();
    const second = renderer.session();
    expect(renderer.browsersOpen).toBe(0);
    await first.render(notion);
    await first.render(notion);
    await second.render(notion);
    expect(renderer.browsersOpen).toBe(2);
    await first.close();
    await second.close();
    await renderer.session().close();
    expect(renderer.browsersOpen).toBe(0);
    expect(renderer.launches).toBe(2);
    expect(renderer.renders).toEqual([notion, notion, notion]);
  });

  it("rejects with the signal's reason when cancelled, also while a page hangs", async () => {
    const renderer = createFakePageRenderer({ pages: { "https://x.com/hangs": { hang: true } } });
    const controller = new AbortController();
    const rendering = renderer.session().render("https://x.com/hangs", { signal: controller.signal });
    controller.abort(new Error("cancelled"));
    await expect(rendering).rejects.toThrow("cancelled");
  });
});
