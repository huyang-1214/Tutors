// The WebFetcher seam: gets one web address for the Crawler. Only http and https, never this computer (localhost,
// loopback, the machine's own addresses) nor a link-local address (a cloud server's metadata service), checked after
// resolving the name and again at each redirect, with a time limit, a size cap and a redirect limit, and our
// User-Agent; it can ask for a page only if it changed (ETag, Last-Modified). Each hop connects only to the addresses
// checked for it.
// Private network addresses are allowed, for an intranet wiki. The rules are the same for both adapters; only the
// network under them differs: Node's http and https and name resolution in the app, a table of addresses → responses
// (the fake site) in tests.
import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { isIP, isIPv4, type LookupFunction } from "node:net";
import { networkInterfaces } from "node:os";
import { Readable } from "node:stream";
import type { Validators, WebProblem } from "../../shared/schemas";
import { isWebAddress } from "../../shared/webLinks";

export const userAgent = "Learn & Grill (personal study tool)";

export type WebFetchLimits = { timeoutMs: number; maxBytes: number; maxRedirects: number };

// The time limit covers the whole get: every redirect and the body.
export const defaultWebFetchLimits: WebFetchLimits = {
  timeoutMs: 20_000,
  maxBytes: 10 * 1024 * 1024,
  maxRedirects: 5,
};

// `finalUrl` is the address after any redirects, without a fragment. Any status is a response, an error one too, and
// 304 Not Modified (with no bytes). `validators` are the response's ETag and Last-Modified, if it sent them.
export type WebResponse = {
  finalUrl: string;
  status: number;
  contentType: string;
  bytes: Uint8Array;
  validators: Validators;
};
export type WebFetchResult = WebResponse | { problem: WebProblem };

export type WebGetOptions = {
  // Aborting it makes `get` reject with the signal's reason.
  signal?: AbortSignal;
  // Asked before each redirect is followed (after the WebFetcher's own refusals); a problem ends the get with it.
  checkRedirect?: (to: URL) => WebProblem | null;
  // A version of the page already held: the server answers 304 when it hasn't changed since.
  validators?: Validators;
};

export interface WebFetcher {
  readonly limits: WebFetchLimits;
  get(address: string, options?: WebGetOptions): Promise<WebFetchResult>;
}

// What the WebFetcher's rules run on: one request with no redirect followed, name resolution, and this machine's own
// addresses. A request connects only to `addresses`, the ones the WebFetcher resolved and checked for its host: a
// name resolved again could answer differently (DNS rebinding). The host name still goes in the Host header and TLS.
export type Network = {
  request(
    url: URL,
    init: { headers: Record<string, string>; signal: AbortSignal; addresses: string[] },
  ): Promise<Response>;
  resolve(hostname: string): Promise<string[]>;
  ownAddresses(): string[];
};

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export function createWebFetcher(network: Network, limits: WebFetchLimits = defaultWebFetchLimits): WebFetcher {
  const problem = (problem: WebProblem): WebFetchResult => ({ problem });

  // The addresses this address's host resolves to, all of them allowed; or why it may not be fetched.
  const checkedAddresses = async (url: URL, signal: AbortSignal): Promise<string[] | { problem: WebProblem }> => {
    if (!isWebAddress(url)) return { problem: { kind: "notHttp" } };
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost")) return { problem: { kind: "thisComputer" } };
    let addresses: string[];
    try {
      addresses = isIP(host) === 0 ? await untilAborted(network.resolve(host), signal) : [host];
    } catch (error) {
      if (signal.aborted) throw error;
      return { problem: { kind: "unreachable" } };
    }
    if (addresses.length === 0) return { problem: { kind: "unreachable" } };
    const own = new Set(network.ownAddresses().map(canonicalAddress));
    const canonical = addresses.map(canonicalAddress);
    if (canonical.some((address) => isLoopback(address) || own.has(address)))
      return { problem: { kind: "thisComputer" } };
    if (canonical.some(isLinkLocal)) return { problem: { kind: "linkLocal" } };
    return addresses;
  };

  const follow = async (start: URL, signal: AbortSignal, options: WebGetOptions): Promise<WebFetchResult> => {
    let url = start;
    for (let redirects = 0; ; redirects++) {
      const addresses = await checkedAddresses(url, signal);
      if ("problem" in addresses) return addresses;
      const refusal = redirects > 0 ? (options.checkRedirect?.(url) ?? null) : null;
      if (refusal !== null) return problem(refusal);
      const response = await network.request(url, { headers: requestHeaders(options.validators), signal, addresses });
      const next = redirectTarget(response, url);
      if (next !== null) {
        await response.body?.cancel();
        if (redirects === limits.maxRedirects) return problem({ kind: "tooManyRedirects", limit: limits.maxRedirects });
        url = next;
        continue;
      }
      const bytes = await readCapped(response, limits.maxBytes);
      if (bytes === null) return problem({ kind: "tooLarge", megabytes: limits.maxBytes / (1024 * 1024) });
      return {
        finalUrl: url.href,
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        bytes,
        validators: validatorsOf(response.headers),
      };
    }
  };

  return {
    limits,
    async get(address, options = {}) {
      let url: URL;
      try {
        url = new URL(address);
      } catch {
        return problem({ kind: "invalidLink" });
      }
      url.hash = "";
      const timeout = AbortSignal.timeout(limits.timeoutMs);
      const signal = options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout]);
      try {
        return await follow(url, signal, options);
      } catch {
        if (options.signal?.aborted) throw options.signal.reason;
        if (timeout.aborted) return problem({ kind: "timeout", seconds: limits.timeoutMs / 1000 });
        // Refused connections, unknown names and broken answers alike: the site couldn't be reached.
        return problem({ kind: "unreachable" });
      }
    },
  };
}

// Node's http and https modules, which never follow a redirect (the WebFetcher checks each), connecting through
// `pinnedLookup` so a request reaches only the addresses checked; the system's name resolution.
export const nodeNetwork: Network = {
  request: (url, { headers, signal, addresses }) =>
    new Promise((resolve, reject) => {
      const client = url.protocol === "https:" ? https : http;
      const request = client.request(url, { headers, signal, lookup: pinnedLookup(addresses) }, (incoming) => {
        try {
          resolve(responseOf(incoming));
        } catch (error) {
          incoming.destroy();
          reject(error);
        }
      });
      request.on("error", reject);
      request.end();
    }),
  resolve: async (hostname) => (await lookup(hostname, { all: true })).map((entry) => entry.address),
  ownAddresses: () =>
    Object.values(networkInterfaces())
      .flat()
      .flatMap((info) => (info === undefined ? [] : [info.address])),
};

export function createNodeWebFetcher(limits: WebFetchLimits = defaultWebFetchLimits): WebFetcher {
  return createWebFetcher(nodeNetwork, limits);
}

// A name lookup for Node's sockets that answers with `addresses` whatever the name. The socket still uses the host
// name for TLS (SNI and the certificate check), as the request's Host header does.
export function pinnedLookup(addresses: string[]): LookupFunction {
  const entries = addresses.map((address) => ({ address, family: isIPv4(address) ? 4 : 6 }));
  return (_hostname, options, callback) => {
    const wanted =
      options.family === 4 || options.family === 6
        ? entries.filter(({ family }) => family === options.family)
        : entries;
    const [first] = wanted;
    if (first === undefined) {
      callback(Object.assign(new Error("No checked address of the family asked for."), { code: "ENOTFOUND" }), "");
    } else if (options.all === true) callback(null, wanted);
    else callback(null, first.address, first.family);
  };
}

// Statuses whose response has no body.
const nullBodyStatuses = new Set([101, 204, 205, 304]);

// A Node response as a fetch `Response`, its body streamed.
function responseOf(incoming: IncomingMessage): Response {
  const status = incoming.statusCode ?? 0;
  const headers = new Headers();
  for (let index = 0; index + 1 < incoming.rawHeaders.length; index += 2) {
    headers.append(incoming.rawHeaders[index]!, incoming.rawHeaders[index + 1]!);
  }
  if (nullBodyStatuses.has(status)) {
    incoming.resume();
    return new Response(null, { status, headers });
  }
  return new Response(Readable.toWeb(incoming) as ReadableStream<Uint8Array>, { status, headers });
}

// Our User-Agent, and the conditions that make the server answer 304 for the version held.
function requestHeaders(validators: Validators = {}): Record<string, string> {
  return {
    "user-agent": userAgent,
    ...(validators.etag === undefined ? {} : { "if-none-match": validators.etag }),
    ...(validators.lastModified === undefined ? {} : { "if-modified-since": validators.lastModified }),
  };
}

function validatorsOf(headers: Headers): Validators {
  const etag = headers.get("etag");
  const lastModified = headers.get("last-modified");
  return { ...(etag === null ? {} : { etag }), ...(lastModified === null ? {} : { lastModified }) };
}

// Where a redirect response sends the request (without a fragment), or null when the response isn't one.
function redirectTarget(response: Response, from: URL): URL | null {
  const location = response.headers.get("location");
  if (!redirectStatuses.has(response.status) || location === null) return null;
  try {
    const next = new URL(location, from);
    next.hash = "";
    return next;
  } catch {
    return null;
  }
}

// The body, or null as soon as it is longer than `maxBytes`, declared or not.
async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  if (response.body === null) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// The promise, or a rejection with the signal's reason once it aborts: name resolution takes no signal.
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

// An IP address written one way: IPv4 dotted (an IPv4-mapped IPv6 address too), IPv6 as eight lowercase groups with
// no leading zeros, and no zone (`%7`). Anything else is returned lowercased.
export function canonicalAddress(address: string): string {
  const bare = address
    .replace(/^\[|\]$/g, "")
    .replace(/%.*$/, "")
    .toLowerCase();
  if (isIPv4(bare) || isIP(bare) !== 6) return bare;
  let text = bare;
  // A dotted IPv4 tail becomes two groups.
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (tail !== null) {
    const [a, b, c, d] = tail.slice(1).map(Number) as [number, number, number, number];
    text = `${text.slice(0, tail.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = "", rest] = text.split("::") as [string, string | undefined];
  const headGroups = head === "" ? [] : head.split(":");
  const restGroups = rest === undefined || rest === "" ? [] : rest.split(":");
  const zeros = rest === undefined ? [] : Array<string>(8 - headGroups.length - restGroups.length).fill("0");
  const groups = [...headGroups, ...zeros, ...restGroups].map((group) => parseInt(group, 16));
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    const [high = 0, low = 0] = groups.slice(6);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return groups.map((group) => group.toString(16)).join(":");
}

// Loopback (127.0.0.0/8, ::1) or "this host" (0.0.0.0/8, ::), in canonical form.
function isLoopback(address: string): boolean {
  if (isIPv4(address)) return address.startsWith("127.") || address.startsWith("0.");
  return address === "0:0:0:0:0:0:0:1" || address === "0:0:0:0:0:0:0:0";
}

// Link-local (169.254.0.0/16, fe80::/10), in canonical form: where cloud servers answer with their metadata.
function isLinkLocal(address: string): boolean {
  if (isIPv4(address)) return address.startsWith("169.254.");
  return (parseInt(address.split(":")[0] ?? "", 16) & 0xffc0) === 0xfe80;
}

// A page of the fake site. A body's length is declared unless `undeclaredLength`; `hang` never answers (until the
// get times out or is cancelled); `unreachable` fails as a refused connection does. With an `etag` or `lastModified`,
// it is sent with them, and a request whose If-None-Match is the ETag, or whose If-Modified-Since is no earlier than
// Last-Modified, is answered 304 with no body.
export type FakePage = {
  status?: number;
  contentType?: string;
  body?: string | Uint8Array<ArrayBuffer>;
  location?: string;
  headers?: Record<string, string>;
  etag?: string;
  lastModified?: string;
  undeclaredLength?: boolean;
  hang?: boolean;
  unreachable?: boolean;
};

// Pages by full address (an address not listed answers 404); names resolve to `addresses`, else to a public address.
export type FakeSite = {
  pages: Record<string, FakePage>;
  addresses?: Record<string, string[]>;
  ownAddresses?: string[];
};

// `validators`: the version of the page the request said it held.
export type FakeRequest = { url: string; userAgent: string | null; validators: Validators; at: number };

export type FakeSiteFetcher = WebFetcher & {
  // The site, changeable during a test.
  site: Required<FakeSite>;
  requests: FakeRequest[];
  // The most gets that were ever under way at once.
  readonly maxInFlight: number;
};

const publicAddress = "203.0.113.10";

export function createFakeSiteFetcher(
  site: FakeSite = { pages: {} },
  limits: WebFetchLimits = defaultWebFetchLimits,
): FakeSiteFetcher {
  const table: Required<FakeSite> = { addresses: {}, ownAddresses: [], ...site };
  const requests: FakeRequest[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fetcher = createWebFetcher(
    {
      async request(url, { headers, signal }) {
        const ifNoneMatch = headers["if-none-match"];
        const ifModifiedSince = headers["if-modified-since"];
        requests.push({
          url: url.href,
          userAgent: headers["user-agent"] ?? null,
          validators: {
            ...(ifNoneMatch === undefined ? {} : { etag: ifNoneMatch }),
            ...(ifModifiedSince === undefined ? {} : { lastModified: ifModifiedSince }),
          },
          at: performance.now(),
        });
        const page = table.pages[url.href] ?? { status: 404, contentType: "text/html", body: "<p>Not found</p>" };
        if (page.unreachable === true) throw new TypeError("fetch failed");
        if (page.hang === true) {
          return new Promise<Response>((_, reject) => {
            if (signal.aborted) reject(signal.reason);
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        }
        const responseHeaders = new Headers(page.headers);
        if (page.etag !== undefined) responseHeaders.set("etag", page.etag);
        if (page.lastModified !== undefined) responseHeaders.set("last-modified", page.lastModified);
        const unchanged =
          (page.etag !== undefined && ifNoneMatch === page.etag) ||
          (page.lastModified !== undefined &&
            ifModifiedSince !== undefined &&
            Date.parse(ifModifiedSince) >= Date.parse(page.lastModified));
        if (unchanged) return new Response(null, { status: 304, headers: responseHeaders });
        const body = typeof page.body === "string" ? new TextEncoder().encode(page.body) : page.body;
        if (page.contentType !== undefined) responseHeaders.set("content-type", page.contentType);
        if (page.location !== undefined) responseHeaders.set("location", page.location);
        if (body !== undefined && page.undeclaredLength !== true && !responseHeaders.has("content-length")) {
          responseHeaders.set("content-length", String(body.byteLength));
        }
        return new Response(body ?? null, { status: page.status ?? 200, headers: responseHeaders });
      },
      resolve: async (hostname) => table.addresses[hostname] ?? [publicAddress],
      ownAddresses: () => table.ownAddresses,
    },
    limits,
  );
  return {
    limits,
    site: table,
    requests,
    get maxInFlight() {
      return maxInFlight;
    },
    async get(address, options) {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        return await fetcher.get(address, options);
      } finally {
        inFlight--;
      }
    },
  };
}
