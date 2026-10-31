// The WebFetcher seam: gets one web address for the Crawler (or posts to one, for the NotionPages reader). It follows the address rules (addressRules.ts: http and
// https only, never this computer nor a link-local address, checked after resolving the name) at the address and again
// at each redirect, with a time limit, a size cap and a redirect limit, and our User-Agent; it can ask for a page only
// if it changed (ETag, Last-Modified). A post follows no redirect. Each hop connects only to the addresses checked for it. The rules are the same
// for both adapters; only the network under them differs: Node's http and https and name resolution in the app, a
// table of addresses → responses in tests (the fake site, fakeSiteFetcher.ts).
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import type { Validators, WebProblem } from "../../shared/schemas";
import { checkedAddresses, nodeNames, pinnedLookup, userAgent, type NameResolution } from "./addressRules";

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

// What a post sends: its Content-Type and its text (sent as UTF-8).
export type WebPostBody = { contentType: string; text: string };

export interface WebFetcher {
  get(address: string, options?: WebGetOptions): Promise<WebFetchResult>;
  // Posts the body to the address by the same rules, following no redirect (a redirect is answered as a response).
  post(address: string, body: WebPostBody, options?: { signal?: AbortSignal }): Promise<WebFetchResult>;
}

// What the WebFetcher's rules run on: one request with no redirect followed, name resolution, and this machine's own
// addresses. A request connects only to `addresses`, the ones the WebFetcher resolved and checked for its host: a
// name resolved again could answer differently (DNS rebinding). The host name still goes in the Host header and TLS.
// A request is a GET unless it is a POST, with a body then.
export type Network = NameResolution & {
  request(
    url: URL,
    init: { headers: Record<string, string>; signal: AbortSignal; addresses: string[]; method?: "POST"; body?: string },
  ): Promise<Response>;
};

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export function createWebFetcher(network: Network, limits: WebFetchLimits = defaultWebFetchLimits): WebFetcher {
  const problem = (problem: WebProblem): WebFetchResult => ({ problem });

  // A get follows redirects; a post (`body`) never does.
  const follow = async (
    start: URL,
    signal: AbortSignal,
    options: WebGetOptions,
    body?: WebPostBody,
  ): Promise<WebFetchResult> => {
    let url = start;
    for (let redirects = 0; ; redirects++) {
      const addresses = await checkedAddresses(url, network, signal);
      if ("problem" in addresses) return addresses;
      const refusal = redirects > 0 ? (options.checkRedirect?.(url) ?? null) : null;
      if (refusal !== null) return problem(refusal);
      const headers = requestHeaders(options.validators);
      const response = await network.request(
        url,
        body === undefined
          ? { headers, signal, addresses }
          : {
              headers: { ...headers, "content-type": body.contentType },
              signal,
              addresses,
              method: "POST",
              body: body.text,
            },
      );
      const next = body === undefined ? redirectTarget(response, url) : null;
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

  const send = async (address: string, options: WebGetOptions, body?: WebPostBody): Promise<WebFetchResult> => {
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
      return await follow(url, signal, options, body);
    } catch {
      if (options.signal?.aborted) throw options.signal.reason;
      if (timeout.aborted) return problem({ kind: "timeout", seconds: limits.timeoutMs / 1000 });
      // Refused connections, unknown names and broken answers alike: the site couldn't be reached.
      return problem({ kind: "unreachable" });
    }
  };

  return {
    get: (address, options = {}) => send(address, options),
    post: (address, body, { signal } = {}) => send(address, signal === undefined ? {} : { signal }, body),
  };
}

// Node's http and https modules, which never follow a redirect (the WebFetcher checks each), connecting through
// `pinnedLookup` so a request reaches only the addresses checked; the system's name resolution.
export const nodeNetwork: Network = {
  ...nodeNames,
  request: (url, { headers, signal, addresses, method = "GET", body }) =>
    new Promise((resolve, reject) => {
      const client = url.protocol === "https:" ? https : http;
      const sent = body === undefined ? undefined : Buffer.from(body, "utf8");
      const allHeaders = sent === undefined ? headers : { ...headers, "content-length": String(sent.byteLength) };
      const options = { method, headers: allHeaders, signal, lookup: pinnedLookup(addresses) };
      const request = client.request(url, options, (incoming) => {
        try {
          resolve(responseOf(incoming));
        } catch (error) {
          incoming.destroy();
          reject(error);
        }
      });
      request.on("error", reject);
      request.end(sent);
    }),
};

export function createNodeWebFetcher(limits: WebFetchLimits = defaultWebFetchLimits): WebFetcher {
  return createWebFetcher(nodeNetwork, limits);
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
