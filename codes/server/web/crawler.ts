// The Crawler: finds what a Web link covers. It reads the site's robots.txt, then walks breadth-first from the link
// through the pages in its scope (see scope.ts), following links in HTML pages only, and fetches the supported files
// they link to there under the same rule. One request at a time, with a pause before each after the first; it stops
// at the limit, and a cancel keeps what was found. Identical content is kept once (later copies are listed as
// duplicates), and a page that fails is listed with its problem while the crawl carries on. Each fetched original's
// bytes are handed to the caller's `keep` as they arrive, never held. A page fetched before (by an earlier crawl) is
// asked for only if it changed, and reused on 304. Pure apart from the WebFetcher, the pages fetched before and the
// pause.
import { createHash } from "node:crypto";
import { documentTypeOf } from "../../shared/fileTypes";
import type { DocumentType, Validators, WebProblem } from "../../shared/schemas";
import { defaultMaxPages, maxMaxPages } from "../../shared/webLinks";
import { charsetOfContentType } from "../ingest/converters";
import type { FetchedPagesStore } from "./fetchedPages";
import { extractLinks } from "./links";
import { allowEverything, parseRobots, type Robots } from "./robots";
import { scopeOf, type Scope } from "./scope";
import type { WebFetcher, WebFetchResult, WebGetOptions, WebResponse } from "./webFetcher";

export const defaultCrawlPauseMs = 1000;

// What the crawl tells about a fetched original as it hands its bytes over: `address` is as linked (normalised, no
// fragment); `finalAddress` is where redirects ended; `validators` are what its server sent to identify this version.
export type FetchedOriginal = {
  sha256: string;
  address: string;
  finalAddress: string;
  type: DocumentType;
  contentType: string;
  validators: Validators;
};

// What the crawl reads of the originals fetched before (the fetched-pages store): what an address held last and its
// validators, to ask for the page only if it changed, and the original to reuse when it hasn't.
export type CrawlPages = Pick<FetchedPagesStore, "latest" | "read">;

const nothingFetchedBefore: CrawlPages = { latest: async () => null, read: async () => null };

// One address the crawl fetched, in the order fetched. A fetched item's bytes went to `keep` as it arrived. A
// duplicate's content is the same as the item at `duplicateOf` (its address), which is kept. A failed item's `type` is
// what its address suggests, if anything.
export type CrawlItem =
  | ({ kind: "fetched" } & FetchedOriginal)
  | {
      kind: "duplicate";
      address: string;
      finalAddress: string;
      type: DocumentType;
      sha256: string;
      duplicateOf: string;
    }
  | { kind: "failed"; address: string; type: DocumentType | null; problem: WebProblem };

// How the crawl ended: it ran out of pages, reached the limit with more left, was cancelled, or was refused before
// fetching any page (an invalid link, robots.txt disallowing the link's path or unreadable).
export type CrawlResult =
  | { end: "done" | "stoppedAtLimit" | "cancelled"; items: CrawlItem[] }
  | { end: "refused"; refusal: WebProblem; items: [] };

// Reported before each item is fetched: how many items were found so far, and the address being fetched.
export type CrawlProgress = { found: number; fetching: string };

export type CrawlOptions = {
  // How many items to fetch at most: 50 by default, kept within 1–200.
  maxPages?: number;
  signal?: AbortSignal;
  onProgress?: (progress: CrawlProgress) => void;
  // Takes each fetched original (not a duplicate's) as it arrives, before the next request, so the crawl holds no
  // page's bytes: the crawl API keeps it in the fetched-pages store.
  keep?: (original: FetchedOriginal, bytes: Uint8Array) => Promise<void>;
};

export type Crawler = { crawl(link: string, options?: CrawlOptions): Promise<CrawlResult> };

// `pauseMs`: the pause before each request after the first, 1 s by default (0 in tests); none after a request answered
// 304, which downloaded nothing. `pages`: what was fetched before, by default nothing.
export function createCrawler({
  fetcher,
  pages = nothingFetchedBefore,
  pauseMs = defaultCrawlPauseMs,
}: {
  fetcher: WebFetcher;
  pages?: CrawlPages;
  pauseMs?: number;
}): Crawler {
  return {
    async crawl(link, { maxPages = defaultMaxPages, signal, onProgress, keep } = {}) {
      const limit = Math.min(maxMaxPages, Math.max(1, Math.floor(maxPages)));
      const refused = (refusal: WebProblem): CrawlResult => ({ end: "refused", refusal, items: [] });
      const items: CrawlItem[] = [];
      const cancelled = (): CrawlResult => ({ end: "cancelled", items });
      // The WebFetcher's own result, or null once the crawl is cancelled.
      const get = async (address: string, options: Omit<WebGetOptions, "signal"> = {}) => {
        try {
          return await fetcher.get(address, { signal, ...options });
        } catch (error) {
          if (signal?.aborted) return null;
          throw error;
        }
      };
      // The address got as a page fetched before is asked for only if it changed; a 304 answer is the original held,
      // as if fetched again. `unchanged` says it was.
      const getAgain = async (address: string, checkRedirect: (to: URL) => WebProblem | null) => {
        const before = await pages.latest(address);
        const result = await get(address, { checkRedirect, ...(before === null ? {} : { validators: before }) });
        if (result === null || before === null || "problem" in result || result.status !== 304) {
          return { result, unchanged: false };
        }
        const held = await pages.read(before.sha256);
        if (held === null) return { result, unchanged: false };
        const { etag, lastModified } = before;
        const validators = {
          ...(etag === undefined ? {} : { etag }),
          ...(lastModified === undefined ? {} : { lastModified }),
          ...result.validators,
        };
        const reused: WebResponse = {
          ...result,
          status: 200,
          contentType: held.page.contentType,
          bytes: held.bytes,
          validators,
        };
        return { result: reused, unchanged: true };
      };

      let start: URL;
      try {
        start = new URL(link);
      } catch {
        return refused({ kind: "invalidLink" });
      }
      if (start.protocol !== "http:" && start.protocol !== "https:") return refused({ kind: "notHttp" });
      start.hash = "";

      const robotsResult = await get(new URL("/robots.txt", start).href);
      if (robotsResult === null) return cancelled();
      const robots = robotsOf(robotsResult);
      if ("problem" in robots) return refused(robots.problem);
      if (!robots.allows(pathOf(start))) return refused({ kind: "robotsDisallowed" });

      const scope = scopeOf(start);
      const checkRedirect = (to: URL): WebProblem | null => redirectProblem(to, scope, robots);
      const queue = [start.href];
      // Every address queued, and every address a fetched item ended at, so none is fetched twice.
      const seen = new Set(queue);
      const reached = new Set<string>();
      // The address of the item kept for each content hash.
      const kept = new Map<string, string>();
      // Whether the last request downloaded anything, robots.txt's included.
      let downloaded = true;

      while (queue.length > 0) {
        const address = queue.shift()!;
        if (reached.has(address)) continue;
        if (items.length >= limit) return { end: "stoppedAtLimit", items };
        if (!(await pause(downloaded ? pauseMs : 0, signal))) return cancelled();
        onProgress?.({ found: items.length, fetching: address });
        if (signal?.aborted) return cancelled();
        const { result, unchanged } = await getAgain(address, checkRedirect);
        if (result === null) return cancelled();
        downloaded = !unchanged;
        const item = itemOf(address, result, kept);
        items.push(item);
        if (item.kind === "failed") continue;
        reached.add(item.finalAddress);
        if (item.kind !== "fetched" || "problem" in result) continue;
        const { kind: _kind, ...original } = item;
        await keep?.(original, result.bytes);
        if (item.type !== "html") continue;
        const charset = charsetOfContentType(item.contentType);
        for (const linked of extractLinks(result.bytes, item.finalAddress, charset)) {
          if (seen.has(linked)) continue;
          seen.add(linked);
          const url = new URL(linked);
          if (scope.contains(url) && robots.allows(pathOf(url)) && mayHoldDocument(url)) queue.push(linked);
        }
      }
      return { end: "done", items };
    },
  };
}

// The site's rules: robots.txt as written; none when it has none (a 4xx answer); or, when it can't be read, the
// problem that refuses the crawl (RFC 9309 asks crawlers to stay away then).
function robotsOf(result: WebFetchResult): Robots | { problem: WebProblem } {
  if ("problem" in result) return result;
  if (result.status >= 200 && result.status < 300) return parseRobots(new TextDecoder().decode(result.bytes));
  if (result.status >= 400 && result.status < 500) return allowEverything;
  return { problem: { kind: "status", status: result.status } };
}

function redirectProblem(to: URL, scope: Scope, robots: Robots): WebProblem | null {
  if (!scope.contains(to)) return { kind: "movedOutsidePath", to: to.href };
  if (!robots.allows(pathOf(to))) return { kind: "robotsDisallowed" };
  return null;
}

function itemOf(address: string, result: WebFetchResult, kept: Map<string, string>): CrawlItem {
  const failed = (problem: WebProblem): CrawlItem => ({
    kind: "failed",
    address,
    type: typeSuggestedBy(address),
    problem,
  });
  if ("problem" in result) return failed(result.problem);
  if (result.status < 200 || result.status >= 300) return failed({ kind: "status", status: result.status });
  const type = typeOf(result.finalUrl, result.contentType);
  if (type === null) return failed({ kind: "unsupportedType", contentType: mimeOf(result.contentType) });
  const sha256 = createHash("sha256").update(result.bytes).digest("hex");
  const finalAddress = result.finalUrl;
  const original = kept.get(sha256);
  if (original !== undefined) return { kind: "duplicate", address, finalAddress, type, sha256, duplicateOf: original };
  kept.set(sha256, address);
  const { contentType, validators } = result;
  return { kind: "fetched", sha256, address, finalAddress, type, contentType, validators };
}

// The path with its query string, as robots.txt rules match it.
function pathOf(url: URL): string {
  return `${url.pathname}${url.search}`;
}

// Content types of the Document types; text/plain is left to the extension (a .md or .csv is often served as it).
const typesByMime: Record<string, DocumentType> = {
  "text/html": "html",
  "application/xhtml+xml": "html",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/csv": "csv",
  "text/markdown": "md",
  "text/x-markdown": "md",
};

// Extensions of pages a server builds, fetched like pages without an extension.
const pageExtensions = new Set([".php", ".asp", ".aspx", ".jsp", ".jspx", ".shtml", ".xhtml", ".cfm", ".cgi", ".do"]);

function mimeOf(contentType: string): string {
  return (contentType.split(";")[0] ?? "").trim().toLowerCase();
}

// The Document type of what was fetched: a specific content type first, else the address's extension, else plain
// text; null when it is none of them (an image or a feed, say).
function typeOf(finalAddress: string, contentType: string): DocumentType | null {
  const mime = mimeOf(contentType);
  const byMime = typesByMime[mime];
  if (byMime !== undefined) return byMime;
  const byExtension = documentTypeOf(new URL(finalAddress).pathname);
  if (byExtension !== null) return byExtension;
  return mime === "text/plain" ? "txt" : null;
}

// The extension of an address's last path segment ("" when it has none).
function extensionOf(url: URL): string {
  const segment = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
  return /\.[a-z0-9]{1,8}$/i.exec(segment)?.[0].toLowerCase() ?? "";
}

// Whether a linked address may be a page or a supported file: no extension, a page's, or a Document type's. An image
// or an archive, say, is never fetched.
function mayHoldDocument(url: URL): boolean {
  const extension = extensionOf(url);
  return extension === "" || pageExtensions.has(extension) || documentTypeOf(url.pathname) !== null;
}

// The type an address suggests before it is fetched: its extension's, or HTML for a page's address.
function typeSuggestedBy(address: string): DocumentType | null {
  const url = new URL(address);
  const byExtension = documentTypeOf(url.pathname);
  if (byExtension !== null) return byExtension;
  const extension = extensionOf(url);
  return extension === "" || pageExtensions.has(extension) ? "html" : null;
}

// Waits `ms` unless the signal aborts first; false when it did (or had).
function pause(ms: number, signal: AbortSignal | undefined): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (ms <= 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
