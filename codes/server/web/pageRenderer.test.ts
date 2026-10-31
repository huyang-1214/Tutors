import { describe, expect, it } from "vitest";
import { createFakePageRenderer } from "./fakePageRenderer";
import { checkRequest } from "./pageRenderer";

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

// Name resolution faked: these names resolve to these addresses, any other to a public one; this machine is
// 192.168.1.20 and fe80::1234.
const names = {
  resolve: async (hostname: string): Promise<string[]> =>
    ({
      "loopback.example": ["127.0.0.1"],
      "mine.example": ["192.168.1.20"],
      "metadata.example": ["169.254.169.254"],
      "intranet.example": ["192.168.1.30"],
      "nowhere.example": [],
    })[hostname] ?? ["203.0.113.10"],
  ownAddresses: () => ["192.168.1.20", "fe80::1234%7"],
};

describe("the PageRenderer's request check", () => {
  it("lets the browser ask for http and https addresses on other computers, an intranet's too", async () => {
    for (const address of [
      "https://x.notion.site/Page-123",
      "http://cdn.example/app.js?v=2",
      "https://intranet.example/wiki",
      "http://10.0.0.5/",
    ]) {
      expect(await checkRequest(address, names), address).toBeNull();
    }
  });

  it("checks web sockets by the same rules", async () => {
    expect(await checkRequest("wss://x.notion.site/socket", names)).toBeNull();
    expect(await checkRequest("ws://localhost:4317/", names)).toEqual({ kind: "thisComputer" });
    expect(await checkRequest("wss://metadata.example/", names)).toEqual({ kind: "linkLocal" });
  });

  it("refuses other schemes", async () => {
    for (const address of ["file:///C:/secret.txt", "ftp://x.com/a.txt", "chrome://settings/", "edge://flags/"]) {
      expect(await checkRequest(address, names), address).toEqual({ kind: "notHttp" });
    }
    expect(await checkRequest("not an address", names)).toEqual({ kind: "invalidLink" });
  });

  it("refuses this computer, after resolving the name", async () => {
    for (const address of [
      "http://localhost:4317/api/sessions",
      "http://app.localhost/",
      "http://127.0.0.1:4317/",
      "http://[::1]/",
      "http://0.0.0.0/",
      "http://192.168.1.20/",
      "http://loopback.example/",
      "http://mine.example/",
    ]) {
      expect(await checkRequest(address, names), address).toEqual({ kind: "thisComputer" });
    }
  });

  it("refuses link-local addresses, after resolving the name", async () => {
    for (const address of [
      "http://169.254.169.254/latest/meta-data/",
      "http://[fe80::1]/",
      "http://metadata.example/",
    ]) {
      expect(await checkRequest(address, names), address).toEqual({ kind: "linkLocal" });
    }
  });

  it("refuses a name that doesn't resolve", async () => {
    expect(await checkRequest("https://nowhere.example/", names)).toEqual({ kind: "unreachable" });
    const failing = { ...names, resolve: async () => Promise.reject(new Error("ENOTFOUND")) };
    expect(await checkRequest("https://x.com/", failing)).toEqual({ kind: "unreachable" });
  });
});
