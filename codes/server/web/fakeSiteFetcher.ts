// The fake site: a WebFetcher for tests, with the same rules as the real one over a table of addresses → responses
// in place of the network (as scriptedRunner.ts stands in for Claude).
import type { Validators } from "../../shared/schemas";
import { createWebFetcher, defaultWebFetchLimits, type WebFetcher, type WebFetchLimits } from "./webFetcher";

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
