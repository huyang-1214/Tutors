// The WebFetcher seam: gets one web address for the Crawler. It follows the address rules (addressRules.ts: http and
// https only, never this computer nor a link-local address, checked after resolving the name) at the address and again
// at each redirect, with a time limit, a size cap and a redirect limit, and our User-Agent; it can ask for a page only
// if it changed (ETag, Last-Modified). Each hop connects only to the addresses checked for it. The rules are the same
// for both adapters; only the network under them differs: Node's http and https and name resolution in the app, a
// table of addresses → responses in tests (the fake site, fakeSiteFetcher.ts).
import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { isIPv4, type LookupFunction } from "node:net";
import { networkInterfaces } from "node:os";
import { Readable } from "node:stream";
import type { Validators, WebProblem } from "../../shared/schemas";
import { checkedAddresses, type NameResolution } from "./addressRules";

export const userAgent = "Learn & Grill (personal study tool)";

export type WebFetchLimits = { timeoutMs: number; maxBytes: number; maxRedirects: number };

// The time limit covers the whole get: every redirect and the body.
export const defaultWebFetchLimits: WebFetchLimits = {
  timeoutMs: 20_000,
  maxBytes: 10 * 1024 * 1024,
  maxRedirects: 5,
};

// `finalUrl` is the address after any redirects, without a fragment. Any status is a response, an error one too, and
// 304 Not Modified (with no bytes). `validators` are the response's ETag and Last-Modified, if it sent them;
// `retryAfter` its Retry-After (how long to wait before asking again, after a 429), if it sent one.
export type WebResponse = {
  finalUrl: string;
  status: number;
  contentType: string;
  bytes: Uint8Array;
  validators: Validators;
  retryAfter?: string;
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
  get(address: string, options?: WebGetOptions): Promise<WebFetchResult>;
}

// What the WebFetcher's rules run on: one request with no redirect followed, name resolution, and this machine's own
// addresses. A request connects only to `addresses`, the ones the WebFetcher resolved and checked for its host: a
// name resolved again could answer differently (DNS rebinding). The host name still goes in the Host header and TLS.
export type Network = NameResolution & {
  request(
    url: URL,
    init: { headers: Record<string, string>; signal: AbortSignal; addresses: string[] },
  ): Promise<Response>;
};

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export function createWebFetcher(network: Network, limits: WebFetchLimits = defaultWebFetchLimits): WebFetcher {
  const problem = (problem: WebProblem): WebFetchResult => ({ problem });

  const follow = async (start: URL, signal: AbortSignal, options: WebGetOptions): Promise<WebFetchResult> => {
    let url = start;
    for (let redirects = 0; ; redirects++) {
      const addresses = await checkedAddresses(url, network, signal);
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
      const retryAfter = response.headers.get("retry-after");
      return {
        finalUrl: url.href,
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        bytes,
        validators: validatorsOf(response.headers),
        ...(retryAfter === null ? {} : { retryAfter }),
      };
    }
  };

  return {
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
