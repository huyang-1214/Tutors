// The browser's only way out: a proxy on this computer that every request the PageRenderer's browser makes goes
// through (loopback addresses too: playwright-core takes them off Chromium's proxy bypass list). Each request, each
// redirect hop and each tunnel (https, web sockets) is checked with the address rules (addressRules.ts) and connects
// only to the addresses checked for it, as the WebFetcher's requests do; others are answered 403. A route in the
// browser can't do this: it never sees a redirect's next hop, and the browser would resolve names again itself.
import http, { type IncomingHttpHeaders } from "node:http";
import { connect, type AddressInfo, type Socket } from "node:net";
import type { Duplex } from "node:stream";
import type { WebProblem } from "../../shared/schemas";
import { checkedAddresses, type NameResolution } from "./addressRules";
import { pinnedLookup } from "./webFetcher";

export type CheckingProxy = {
  // The proxy's address, for the browser: `http://127.0.0.1:<port>`.
  server: string;
  // Why the last request to this host (`URL.host`) was refused, if one was.
  refusalFor(host: string): WebProblem | undefined;
  close(): Promise<void>;
};

// Headers for the proxy itself, not to be passed on.
const proxyHeaders = new Set(["proxy-connection", "proxy-authorization"]);

export async function startCheckingProxy(names: NameResolution): Promise<CheckingProxy> {
  const refusals = new Map<string, WebProblem>();
  const sockets = new Set<Duplex>();
  const check = async (url: URL): Promise<string[] | null> => {
    const checked = await checkedAddresses(url, names);
    if (!("problem" in checked)) return checked;
    refusals.set(url.host, checked.problem);
    return null;
  };

  // A plain http request, by its absolute address.
  const server = http.createServer(async (request, response) => {
    let url: URL;
    try {
      url = new URL(request.url ?? "");
    } catch {
      response.writeHead(400).end();
      return;
    }
    const addresses = url.protocol === "http:" ? await check(url) : null;
    if (addresses === null) {
      response.writeHead(403).end();
      return;
    }
    const upstream = http.request(
      url,
      { method: request.method, headers: passedOn(request.headers), lookup: pinnedLookup(addresses) },
      (incoming) => {
        response.writeHead(incoming.statusCode ?? 502, incoming.rawHeaders);
        incoming.pipe(response);
      },
    );
    upstream.on("error", () => response.destroy());
    response.on("close", () => upstream.destroy());
    request.pipe(upstream);
  });

  // A tunnel to `host:port`, for https and web sockets, checked as an https address.
  server.on("connect", async (request: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    let url: URL;
    try {
      url = new URL(`https://${request.url ?? ""}`);
    } catch {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return;
    }
    const addresses = await check(url);
    if (addresses === null) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const upstream: Socket = connect({
      host: url.hostname.replace(/^\[|\]$/g, ""),
      port: url.port === "" ? 443 : Number(url.port),
      lookup: pinnedLookup(addresses),
    });
    sockets.add(upstream);
    upstream.on("close", () => {
      sockets.delete(upstream);
      socket.destroy();
    });
    upstream.on("error", () => upstream.destroy());
    socket.on("close", () => upstream.destroy());
    upstream.once("connect", () => {
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
  });

  // A web socket asked for without a tunnel isn't passed on.
  server.on("upgrade", (_request: http.IncomingMessage, socket: Duplex) => socket.destroy());

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    server: `http://127.0.0.1:${port}`,
    refusalFor: (host) => refusals.get(host),
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function passedOn(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !proxyHeaders.has(name)));
}
