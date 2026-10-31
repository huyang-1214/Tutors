import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { pinnedLookup, userAgent } from "./addressRules";
import { createFakeSiteFetcher } from "./fakeSiteFetcher";
import {
  createWebFetcher,
  defaultWebFetchLimits,
  nodeNetwork,
  type Network,
  type WebFetchResult,
  type WebResponse,
} from "./webFetcher";

const text = (result: WebFetchResult): string => new TextDecoder().decode((result as WebResponse).bytes);

describe("WebFetcher", () => {
  it("gets a page with its final address, status, content type and bytes, sending our User-Agent", async () => {
    const fetcher = createFakeSiteFetcher({
      pages: { "https://x.com/guide/": { contentType: "text/html; charset=utf-8", body: "<p>Hello</p>" } },
    });
    const result = await fetcher.get("https://x.com/guide/");
    expect(result).toMatchObject({
      finalUrl: "https://x.com/guide/",
      status: 200,
      contentType: "text/html; charset=utf-8",
    });
    expect(text(result)).toBe("<p>Hello</p>");
    expect(fetcher.requests.map((request) => request.userAgent)).toEqual([userAgent]);
    expect(userAgent).toBe("Learn & Grill (personal study tool)");
  });

  describe("validators", () => {
    const site = {
      pages: {
        "https://x.com/tagged": { contentType: "text/html", body: "tagged", etag: '"v1"' },
        "https://x.com/dated": {
          contentType: "text/html",
          body: "dated",
          lastModified: "Mon, 05 Oct 2026 10:00:00 GMT",
        },
        "https://x.com/plain": { contentType: "text/html", body: "plain" },
      },
    };

    it("gives the ETag and Last-Modified a response came with", async () => {
      const fetcher = createFakeSiteFetcher(site);
      expect(await fetcher.get("https://x.com/tagged")).toMatchObject({ validators: { etag: '"v1"' } });
      expect(await fetcher.get("https://x.com/dated")).toMatchObject({
        validators: { lastModified: "Mon, 05 Oct 2026 10:00:00 GMT" },
      });
      expect(await fetcher.get("https://x.com/plain")).toMatchObject({ validators: {} });
    });

    it("asks for the page only if it changed, answering 304 as a response with no bytes", async () => {
      const fetcher = createFakeSiteFetcher(site);
      const tagged = await fetcher.get("https://x.com/tagged", { validators: { etag: '"v1"' } });
      expect(tagged).toMatchObject({ status: 304, bytes: new Uint8Array() });
      const dated = await fetcher.get("https://x.com/dated", {
        validators: { lastModified: "Mon, 05 Oct 2026 10:00:00 GMT" },
      });
      expect(dated).toMatchObject({ status: 304 });
      expect(fetcher.requests.map((request) => request.validators)).toEqual([
        { etag: '"v1"' },
        { lastModified: "Mon, 05 Oct 2026 10:00:00 GMT" },
      ]);
    });

    it("gets a page that changed in full", async () => {
      const fetcher = createFakeSiteFetcher(site);
      const result = await fetcher.get("https://x.com/tagged", { validators: { etag: '"v0"' } });
      expect(result).toMatchObject({ status: 200, validators: { etag: '"v1"' } });
      expect(text(result)).toBe("tagged");
    });
  });

  it("answers an error status as a response, not a problem", async () => {
    const fetcher = createFakeSiteFetcher({ pages: {} });
    const result = await fetcher.get("https://x.com/missing.html");
    expect(result).toMatchObject({ finalUrl: "https://x.com/missing.html", status: 404 });
  });

  it("only gets http and https addresses", async () => {
    const fetcher = createFakeSiteFetcher({ pages: {} });
    for (const address of ["file:///C:/secret.txt", "ftp://x.com/a.txt", "data:text/plain,hi"]) {
      expect(await fetcher.get(address)).toEqual({ problem: { kind: "notHttp" } });
    }
    expect(await fetcher.get("not an address")).toEqual({ problem: { kind: "invalidLink" } });
    expect(fetcher.requests).toEqual([]);
  });

  describe("this computer's addresses", () => {
    const fetcher = createFakeSiteFetcher({
      pages: {},
      addresses: {
        "loopback.example": ["127.0.0.1"],
        "loopback6.example": ["::1"],
        "mapped.example": ["::ffff:127.0.0.1"],
        "mine.example": ["192.168.1.20"],
        "mine6.example": ["fe80::1234"],
        "mixed.example": ["93.184.216.34", "127.0.0.2"],
        "intranet.example": ["192.168.1.30"],
        "wiki.corp": ["10.1.2.3"],
      },
      ownAddresses: ["192.168.1.20", "fe80::1234%7"],
    });

    it("refuses localhost, loopback and the machine's own addresses, after resolving the name", async () => {
      for (const address of [
        "http://localhost:4317/api/sessions",
        "http://LOCALHOST/",
        "http://app.localhost/",
        "http://127.0.0.1/",
        "http://127.1/",
        "http://2130706433/",
        "http://0.0.0.0/",
        "http://[::1]:4317/",
        "http://[::ffff:127.0.0.1]/",
        "http://[::]/",
        "http://192.168.1.20/",
        "http://loopback.example/",
        "http://loopback6.example/",
        "http://mapped.example/",
        "http://mine.example/",
        "http://mine6.example/",
        "http://mixed.example/",
      ]) {
        expect(await fetcher.get(address), address).toEqual({ problem: { kind: "thisComputer" } });
      }
      expect(fetcher.requests).toEqual([]);
    });

    it("allows private network addresses", async () => {
      expect(await fetcher.get("http://intranet.example/")).toMatchObject({ status: 404 });
      expect(await fetcher.get("http://wiki.corp/")).toMatchObject({ status: 404 });
      expect(await fetcher.get("http://10.0.0.5/")).toMatchObject({ status: 404 });
      expect(await fetcher.get("http://[fec0::1]/")).toMatchObject({ status: 404 });
      expect(await fetcher.get("http://169.255.0.1/")).toMatchObject({ status: 404 });
    });
  });

  it("refuses link-local addresses, such as a cloud server's metadata service, after resolving the name", async () => {
    const fetcher = createFakeSiteFetcher({
      pages: { "https://x.com/away": { status: 302, location: "http://169.254.169.254/latest/meta-data/" } },
      addresses: {
        "metadata.example": ["169.254.169.254"],
        "link6.example": ["fe80::1"],
        "mixed.example": ["93.184.216.34", "169.254.0.1"],
      },
    });
    for (const address of [
      "http://169.254.169.254/latest/meta-data/",
      "http://169.254.0.1/",
      "http://[fe80::1]/",
      "http://[febf:ffff::1]/",
      "http://[::ffff:169.254.169.254]/",
      "http://metadata.example/",
      "http://link6.example/",
      "http://mixed.example/",
      "https://x.com/away",
    ]) {
      expect(await fetcher.get(address), address).toEqual({ problem: { kind: "linkLocal" } });
    }
    expect(fetcher.requests.map((request) => request.url)).toEqual(["https://x.com/away"]);
  });

  it("counts a name that doesn't resolve, or a site that doesn't answer, as unreachable", async () => {
    const fetcher = createFakeSiteFetcher({
      pages: { "https://down.example/": { unreachable: true } },
      addresses: { "nowhere.example": [] },
    });
    expect(await fetcher.get("https://nowhere.example/")).toEqual({ problem: { kind: "unreachable" } });
    expect(await fetcher.get("https://down.example/")).toEqual({ problem: { kind: "unreachable" } });
  });

  describe("redirects", () => {
    const hops = (count: number) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, index) => [
          `https://x.com/hop${index}`,
          { status: 301, location: `/hop${index + 1}` },
        ]),
      );

    it("follows up to 5, giving the final address", async () => {
      const fetcher = createFakeSiteFetcher({
        pages: { ...hops(5), "https://x.com/hop5": { contentType: "text/html", body: "end" } },
      });
      const result = await fetcher.get("https://x.com/hop0");
      expect(result).toMatchObject({ finalUrl: "https://x.com/hop5", status: 200 });
      expect(text(result)).toBe("end");
    });

    it("gives up after 5", async () => {
      const fetcher = createFakeSiteFetcher({ pages: { ...hops(6), "https://x.com/hop6": { body: "end" } } });
      expect(await fetcher.get("https://x.com/hop0")).toEqual({ problem: { kind: "tooManyRedirects", limit: 5 } });
      expect(fetcher.requests).toHaveLength(6);
    });

    it("refuses a redirect to this computer or away from http and https, without following it", async () => {
      const fetcher = createFakeSiteFetcher({
        pages: {
          "https://x.com/a": { status: 302, location: "http://127.0.0.1:4317/api/sessions" },
          "https://x.com/b": { status: 307, location: "file:///C:/secret.txt" },
        },
      });
      expect(await fetcher.get("https://x.com/a")).toEqual({ problem: { kind: "thisComputer" } });
      expect(await fetcher.get("https://x.com/b")).toEqual({ problem: { kind: "notHttp" } });
      expect(fetcher.requests.map((request) => request.url)).toEqual(["https://x.com/a", "https://x.com/b"]);
    });

    it("asks the caller about each redirect, ending with the caller's problem when it refuses one", async () => {
      const fetcher = createFakeSiteFetcher({
        pages: { "https://x.com/guide/old": { status: 301, location: "https://x.com/elsewhere/new" } },
      });
      const result = await fetcher.get("https://x.com/guide/old", {
        checkRedirect: (to) => (to.pathname.startsWith("/guide/") ? null : { kind: "movedOutsideReach", to: to.href }),
      });
      expect(result).toEqual({ problem: { kind: "movedOutsideReach", to: "https://x.com/elsewhere/new" } });
      expect(fetcher.requests).toHaveLength(1);
    });
  });

  it("gives up on a page that takes longer than the timeout", async () => {
    const fetcher = createFakeSiteFetcher(
      { pages: { "https://x.com/slow": { hang: true } } },
      { timeoutMs: 30, maxBytes: 1000, maxRedirects: 5 },
    );
    expect(await fetcher.get("https://x.com/slow")).toEqual({ problem: { kind: "timeout", seconds: 0.03 } });
  });

  it("has a 20-second timeout, a 10 MB cap and 5 redirects by default", async () => {
    const fetcher = createFakeSiteFetcher({
      pages: { "https://x.com/big": { body: new Uint8Array(10 * 1024 * 1024 + 1) } },
    });
    expect(defaultWebFetchLimits).toEqual({ timeoutMs: 20_000, maxBytes: 10 * 1024 * 1024, maxRedirects: 5 });
    expect(await fetcher.get("https://x.com/big")).toEqual({ problem: { kind: "tooLarge", megabytes: 10 } });
  });

  it("stops reading a body past the cap, whether or not its length is declared", async () => {
    const limits = { timeoutMs: 1000, maxBytes: 1024 * 1024, maxRedirects: 5 };
    const fetcher = createFakeSiteFetcher(
      {
        pages: {
          "https://x.com/declared": { body: "small", headers: { "content-length": String(2 * 1024 * 1024) } },
          "https://x.com/streamed": { body: new Uint8Array(1024 * 1024 + 1), undeclaredLength: true },
          "https://x.com/fits": { body: new Uint8Array(1024 * 1024) },
        },
      },
      limits,
    );
    expect(await fetcher.get("https://x.com/declared")).toEqual({ problem: { kind: "tooLarge", megabytes: 1 } });
    expect(await fetcher.get("https://x.com/streamed")).toEqual({ problem: { kind: "tooLarge", megabytes: 1 } });
    expect(await fetcher.get("https://x.com/fits")).toMatchObject({ status: 200 });
  });

  describe("connecting only to the address checked", () => {
    // A name whose answer changes between lookups, as a rebinding attack's does: public first, this computer next.
    const rebinding = (): { network: Network; resolved: string[]; connectedTo: string[][] } => {
      const answers = [["93.184.216.34"], ["127.0.0.1"]];
      const resolved: string[] = [];
      const connectedTo: string[][] = [];
      const network: Network = {
        async request(url, { addresses }) {
          connectedTo.push(addresses);
          if (url.pathname === "/hop") return new Response(null, { status: 302, headers: { location: "/end" } });
          return new Response("ok", { status: 200 });
        },
        async resolve(hostname) {
          resolved.push(hostname);
          return answers[Math.min(resolved.length - 1, answers.length - 1)]!;
        },
        ownAddresses: () => [],
      };
      return { network, resolved, connectedTo };
    };

    it("resolves the name once and connects to the addresses it checked", async () => {
      const { network, resolved, connectedTo } = rebinding();
      expect(await createWebFetcher(network).get("https://rebind.example/")).toMatchObject({ status: 200 });
      expect(resolved).toEqual(["rebind.example"]);
      expect(connectedTo).toEqual([["93.184.216.34"]]);
    });

    it("checks each redirect hop's addresses the same way", async () => {
      const { network, connectedTo } = rebinding();
      expect(await createWebFetcher(network).get("https://rebind.example/hop")).toEqual({
        problem: { kind: "thisComputer" },
      });
      expect(connectedTo).toEqual([["93.184.216.34"]]);
    });

    it("connects to an address written in the link without resolving it", async () => {
      const { network, resolved, connectedTo } = rebinding();
      await createWebFetcher(network).get("http://[2001:db8::5]:8080/");
      expect(resolved).toEqual([]);
      expect(connectedTo).toEqual([["2001:db8::5"]]);
    });

    it("answers Node's lookup with only the addresses checked, whatever the name", () => {
      const lookup = pinnedLookup(["93.184.216.34", "2001:db8::5"]);
      const answers: unknown[] = [];
      lookup("rebind.example", { all: true }, (error, address) => answers.push([error, address]));
      lookup("rebind.example", {}, (error, address, family) => answers.push([error, address, family]));
      lookup("rebind.example", { family: 6 }, (error, address, family) => answers.push([error, address, family]));
      lookup("rebind.example", { family: 4, all: true }, (error, address) => answers.push([error, address]));
      expect(answers).toEqual([
        [
          null,
          [
            { address: "93.184.216.34", family: 4 },
            { address: "2001:db8::5", family: 6 },
          ],
        ],
        [null, "93.184.216.34", 4],
        [null, "2001:db8::5", 6],
        [null, [{ address: "93.184.216.34", family: 4 }]],
      ]);
    });

    it("makes Node's request to the pinned address, keeping the name in the Host header", async () => {
      // A local server stands in for the site: the name doesn't resolve at all, so only the pinned address reaches it.
      const server = createServer((request, response) => {
        response.setHeader("content-type", "text/plain");
        response.setHeader("etag", '"v1"');
        if (request.headers["if-none-match"] === '"v1"') {
          response.statusCode = 304;
          response.end();
          return;
        }
        response.end(`host ${request.headers.host} agent ${request.headers["user-agent"]}`);
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as AddressInfo;
      try {
        const response = await nodeNetwork.request(new URL(`http://site.invalid:${port}/page`), {
          headers: { "user-agent": userAgent },
          signal: AbortSignal.timeout(5000),
          addresses: ["127.0.0.1"],
        });
        expect(response.status).toBe(200);
        expect(response.headers.get("etag")).toBe('"v1"');
        expect(await response.text()).toBe(`host site.invalid:${port} agent ${userAgent}`);
        const unchanged = await nodeNetwork.request(new URL(`http://site.invalid:${port}/page`), {
          headers: { "if-none-match": '"v1"' },
          signal: AbortSignal.timeout(5000),
          addresses: ["127.0.0.1"],
        });
        expect(unchanged.status).toBe(304);
        expect(unchanged.body).toBeNull();
      } finally {
        server.close();
      }
    });
  });

  describe("posting", () => {
    it("posts a body with its content type and our User-Agent, answering as a get does", async () => {
      const fetcher = createFakeSiteFetcher({
        pages: {
          "https://api.x.com/load": {
            answer: ({ method, body }) => ({ contentType: "application/json", body: JSON.stringify({ method, body }) }),
          },
        },
      });
      const result = await fetcher.post("https://api.x.com/load", { contentType: "application/json", text: '{"a":1}' });
      expect(result).toMatchObject({ finalUrl: "https://api.x.com/load", status: 200 });
      expect(JSON.parse(text(result))).toEqual({ method: "POST", body: '{"a":1}' });
      expect(fetcher.requests).toMatchObject([
        { url: "https://api.x.com/load", method: "POST", body: '{"a":1}', contentType: "application/json", userAgent },
      ]);
    });

    it("goes by the same address rules", async () => {
      const fetcher = createFakeSiteFetcher({ pages: {}, addresses: { "meta.example": ["169.254.169.254"] } });
      const body = { contentType: "application/json", text: "{}" };
      expect(await fetcher.post("http://localhost:4317/api", body)).toEqual({ problem: { kind: "thisComputer" } });
      expect(await fetcher.post("http://meta.example/api", body)).toEqual({ problem: { kind: "linkLocal" } });
      expect(await fetcher.post("file:///C:/x", body)).toEqual({ problem: { kind: "notHttp" } });
      expect(fetcher.requests).toEqual([]);
    });

    it("follows no redirect, answering it as a response", async () => {
      const fetcher = createFakeSiteFetcher({
        pages: { "https://api.x.com/load": { status: 307, location: "https://elsewhere.example/" } },
      });
      const result = await fetcher.post("https://api.x.com/load", { contentType: "application/json", text: "{}" });
      expect(result).toMatchObject({ finalUrl: "https://api.x.com/load", status: 307 });
      expect(fetcher.requests).toHaveLength(1);
    });

    it("makes Node's request with the method and body", async () => {
      const server = createServer((request, response) => {
        let received = "";
        request.on("data", (chunk) => (received += chunk));
        request.on("end", () =>
          response.end(
            `${request.method} ${request.headers["content-type"]} ${request.headers["content-length"]} ${received}`,
          ),
        );
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address() as AddressInfo;
      try {
        const response = await nodeNetwork.request(new URL(`http://site.invalid:${port}/api`), {
          headers: { "content-type": "application/json" },
          signal: AbortSignal.timeout(5000),
          addresses: ["127.0.0.1"],
          method: "POST",
          body: '{"é":1}',
        });
        expect(await response.text()).toBe('POST application/json 8 {"é":1}');
      } finally {
        server.close();
      }
    });
  });

  it("rejects with the caller's reason when the caller cancels", async () => {
    const fetcher = createFakeSiteFetcher({ pages: { "https://x.com/slow": { hang: true } } });
    const controller = new AbortController();
    const result = fetcher.get("https://x.com/slow", { signal: controller.signal });
    controller.abort(new Error("cancelled"));
    await expect(result).rejects.toThrow("cancelled");
  });
});
