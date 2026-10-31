import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { startCheckingProxy, type CheckingProxy } from "./browserProxy";

// Name resolution faked, as for the WebFetcher: these names resolve to these addresses; this machine is 192.168.1.20.
const names = {
  resolve: async (hostname: string): Promise<string[]> =>
    ({ "loopback.example": ["127.0.0.1"], "metadata.example": ["169.254.169.254"] })[hostname] ?? [],
  ownAddresses: () => ["192.168.1.20"],
};

let proxy: CheckingProxy | undefined;
afterEach(() => proxy?.close());

// The status the proxy answers a request with: a tunnel (CONNECT, for https and web sockets) to `target` as
// `host:port`, or a plain http request for `target` as an address.
function ask(server: string, method: "CONNECT" | "GET", target: string): Promise<number> {
  const { hostname, port } = new URL(server);
  return new Promise((resolve, reject) => {
    const request = http.request({ host: hostname, port, method, path: target });
    request.on("connect", (response, socket) => {
      socket.destroy();
      resolve(response.statusCode ?? 0);
    });
    request.on("response", (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    request.on("error", reject);
    request.end();
  });
}

describe("the browser's checking proxy", () => {
  it("refuses tunnels to this computer or a link-local address, saying why", async () => {
    proxy = await startCheckingProxy(names);
    for (const target of ["localhost:4317", "127.0.0.1:443", "[::1]:443", "192.168.1.20:443", "loopback.example:443"]) {
      expect(await ask(proxy.server, "CONNECT", target), target).toBe(403);
    }
    expect(await ask(proxy.server, "CONNECT", "metadata.example:443")).toBe(403);
    expect(proxy.refusalFor("loopback.example")).toEqual({ kind: "thisComputer" });
    expect(proxy.refusalFor("metadata.example")).toEqual({ kind: "linkLocal" });
  });

  it("refuses plain requests to them, and anything but http", async () => {
    proxy = await startCheckingProxy(names);
    expect(await ask(proxy.server, "GET", "http://localhost:4317/api/sessions")).toBe(403);
    expect(await ask(proxy.server, "GET", "http://loopback.example/")).toBe(403);
    expect(await ask(proxy.server, "GET", "http://169.254.169.254/latest/meta-data/")).toBe(403);
    expect(await ask(proxy.server, "GET", "ftp://x.com/a.txt")).toBe(403);
    expect(proxy.refusalFor("169.254.169.254")).toEqual({ kind: "linkLocal" });
  });

  it("refuses a name that doesn't resolve", async () => {
    proxy = await startCheckingProxy(names);
    expect(await ask(proxy.server, "CONNECT", "nowhere.example:443")).toBe(403);
    expect(proxy.refusalFor("nowhere.example")).toEqual({ kind: "unreachable" });
  });
});
