import { describe, expect, it } from "vitest";
import { checkRequest } from "./addressRules";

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
