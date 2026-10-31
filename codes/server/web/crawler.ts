// The Crawler: finds what a Web link reaches. It reads the site's robots.txt, then walks breadth-first from the link
// through the pages in its Reach (see reach.ts), counting the clicks to each, following links in HTML pages only, and
// fetches the supported files they link to under the same rule (a file is a click further than its page; Linked from
// this page takes any path on the site, Under this address only its folder). Other sites are never fetched; a redirect
// out of the Reach ends that page with its problem. One request at a time, with a pause before each after the first; it
// stops at the limit, and a cancel keeps what was found. Identical content is kept once (later copies are listed as
// duplicates), and a page that fails is listed with its problem while the crawl carries on. Each fetched original's
// bytes are handed to the caller's `keep` as they arrive, never held. A page fetched before (by an earlier crawl) is
// asked for only if it changed, and reused on 304. A page with nothing readable (fewer than 30 words of main text) is
// rendered in the browser (the PageRenderer, ADR 0008) and the finished page kept in its place; once a render on a site
// gave something readable, the rest of the crawl's pages on that site are rendered straight away. A page of a public
// Notion site (`*.notion.site/…<id>`) is read first from Notion's page data (NotionPages, ADR 0009), neither fetched nor
// rendered: its sub-pages are its links; when that route answers in a format not known, can't be reached or answers an
// error status other than 429, the page is rendered in the browser instead (and, unless it was a 4xx status, that page's
// own, so are the rest of the crawl's pages on that site); a Notion page is read once, whatever address names it. A site that answers 429 Too Many Requests, Notion's
// page data included, is asked once more after the wait it names. Pure apart from the WebFetcher, the PageRenderer,
// NotionPages, the pages fetched before and the waits.
import { documentTypeOf } from "../../shared/fileTypes";
import type { CrawlEnd, DocumentType, Validators, WebProblem } from "../../shared/schemas";
import {
  defaultMaxPages,
  maxMaxPages,
  minReadableWords,
  parseWebLink,
  urlExtension,
  type Reach,
} from "../../shared/webLinks";
import { readHtmlPage } from "../ingest/converters";
import { charsetOfContentType, mimeTypeOf } from "./contentType";
import type { FetchedPagesStore } from "./fetchedPages";
import { extractLinks } from "./links";
import { notionPageIdOf } from "./notionBlocks";
import { isNotionSite, type NotionPages, type NotionReadResult } from "./notionPages";
import type { PageRenderer, RenderedPage, RenderResult } from "./pageRenderer";
import { renderedPageId, sha256Of } from "./reading";
import { allowEverything, parseRobots, type Robots } from "./robots";
import { reachOf, type ReachRule } from "./reach";
import type { WebFetcher, WebFetchResult, WebGetOptions, WebResponse } from "./webFetcher";

export const defaultCrawlPauseMs = 1000;

// What the crawl tells about a fetched original as it hands its bytes over: `address` is as linked (normalised, no
// fragment); `finalAddress` is where redirects ended; `validators` are what its server sent to identify this version.
// A rendered page's original is its finished HTML (UTF-8), its hash that of its main text, and it has no validators.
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
// fetching any page (an invalid link, robots.txt disallowing the link's path or unreadable). `noBrowser`: a page
// needed rendering but neither Edge nor Chrome was found, so it was kept as fetched.
export type CrawlResult =
  { end: CrawlEnd; items: CrawlItem[]; noBrowser: boolean } | { end: "refused"; refusal: WebProblem; items: [] };

// Reported before each item is fetched or rendered: how many items were found so far, the address being fetched, and
// whether the crawl is reading pages with the browser (from its first render on).
export type CrawlProgress = { found: number; fetching: string; rendering: boolean };

export type CrawlOptions = {
  // How many items to fetch at most: 50 by default, kept within 1–200.
  maxPages?: number;
  // The link's Reach, Under this address by default, and Linked from this page's clicks (2 by default).
  reach?: Reach;
  clicks?: number;
  signal?: AbortSignal;
  onProgress?: (progress: CrawlProgress) => void;
  // Takes each fetched original (not a duplicate's) as it arrives, before the next request, so the crawl holds no
  // page's bytes: the crawl API keeps it in the fetched-pages store.
  keep?: (original: FetchedOriginal, bytes: Uint8Array) => Promise<void>;
};

export type Crawler = { crawl(link: string, options?: CrawlOptions): Promise<CrawlResult> };

// Waits `ms` unless the signal aborts first; false when it did (or had).
export type Sleep = (ms: number, signal: AbortSignal | undefined) => Promise<boolean>;

// What a fetch or render got before it is told apart from the items before it: the original, with its hash.
type Got = Omit<FetchedOriginal, "address"> & { bytes: Uint8Array };

// Without a Notion reader, every Notion page is rendered.
const noNotionPages: NotionPages = { read: async () => ({ unsupported: true }) };

// `pauseMs`: the pause before each request after the first, 1 s by default (0 in tests); none after a request answered
// 304, which downloaded nothing. `pages`: what was fetched before, by default nothing. `sleep` and `now`: the waits
// (the pause, a 429's Retry-After) and the clock a Retry-After date is read by.
export function createCrawler({
  fetcher,
  renderer,
  notion = noNotionPages,
  pages = nothingFetchedBefore,
  pauseMs = defaultCrawlPauseMs,
  sleep = pause,
  now = Date.now,
}: {
  fetcher: WebFetcher;
  renderer: PageRenderer;
  notion?: NotionPages;
  pages?: CrawlPages;
  pauseMs?: number;
  sleep?: Sleep;
  now?: () => number;
}): Crawler {
  return {
    async crawl(link, { maxPages = defaultMaxPages, reach = "under", clicks, signal, onProgress, keep } = {}) {
      const limit = Math.min(maxMaxPages, Math.max(1, Math.floor(maxPages)));
      const refused = (refusal: WebProblem): CrawlResult => ({ end: "refused", refusal, items: [] });
      const items: CrawlItem[] = [];
      // Whether a page needed rendering and no browser was found; then nothing more is rendered.
      let noBrowser = false;
      const ended = (end: CrawlEnd): CrawlResult => ({ end, items, noBrowser });
      const cancelled = (): CrawlResult => ended("cancelled");
      // What `ask` answers, or null once the crawl is cancelled.
      const unlessCancelled = async <R>(ask: () => Promise<R>): Promise<R | null> => {
        try {
          return await ask();
        } catch (error) {
          if (signal?.aborted) return null;
          throw error;
        }
      };
      // Asks again once after the wait the site named, when it answered 429 Too Many Requests (`tooMany` gives its
      // Retry-After then, else null); null once the crawl is cancelled.
      const askingTwiceIfTooMany = async <R>(
        ask: () => Promise<R>,
        tooMany: (result: R) => { retryAfter: string | undefined } | null,
      ): Promise<R | null> => {
        const first = await unlessCancelled(ask);
        const limited = first === null ? null : tooMany(first);
        if (limited === null) return first;
        if (!(await sleep(retryWaitMs(limited.retryAfter, now()), signal))) return null;
        return unlessCancelled(ask);
      };
      // The WebFetcher's own result, or null once the crawl is cancelled.
      const get = (address: string, options: Omit<WebGetOptions, "signal"> = {}) =>
        askingTwiceIfTooMany(
          () => fetcher.get(address, { signal, ...options }),
          (result) => ("problem" in result || result.status !== 429 ? null : { retryAfter: result.retryAfter }),
        );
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

      const start = parseWebLink(link);
      if ("problem" in start) return refused(start.problem);
      start.hash = "";

      const session = renderer.session();
      try {
        const robotsResult = await get(new URL("/robots.txt", start).href);
        if (robotsResult === null) return cancelled();
        const robots = robotsOf(robotsResult);
        if ("problem" in robots) return refused(robots.problem);
        if (!robots.allows(pathOf(start))) return refused({ kind: "robotsDisallowed" });

        const rule = reachOf(start, reach, clicks);
        // Addresses to fetch, each with the clicks taken to find it: breadth-first, so the fewest.
        const queue = [{ address: start.href, clicks: 0 }];
        // Every address queued, and every address a fetched item ended at, so none is fetched twice; a Notion page is
        // known by its site and id, as its addresses differ (with its title or without).
        const seen = new Set([start.href, notionKeyOf(start.href)]);
        const reached = new Set<string>();
        // The address of the item kept for each content hash.
        const kept = new Map<string, string>();
        // The sites (origins) whose pages are rendered straight away.
        const renderedSites = new Set<string>();
        // The Notion sites whose page data couldn't be read: their pages are read as any site's.
        const notionDownSites = new Set<string>();
        // Whether the last request downloaded anything, robots.txt's included.
        let downloaded = true;
        // Whether the crawl reads pages with the browser: from its first render on, unless no browser was found.
        let rendering = false;

        // Waits the pause, then reports what comes next; false once the crawl is cancelled.
        const pauseThenReport = async (address: string): Promise<boolean> => {
          if (!(await sleep(downloaded ? pauseMs : 0, signal))) return false;
          onProgress?.({ found: items.length, fetching: address, rendering });
          return !signal?.aborted;
        };
        // Renders the address after the pause; null once the crawl is cancelled.
        const render = async (address: string): Promise<RenderResult | null> => {
          rendering = true;
          if (!(await pauseThenReport(address))) return null;
          const result = await askingTwiceIfTooMany(
            () => session.render(address, { signal }),
            (result) =>
              "problem" in result && result.problem.kind === "status" && result.problem.status === 429
                ? { retryAfter: result.retryAfter }
                : null,
          );
          // Trying the browser and finding none downloaded nothing.
          if (result !== null && "unavailable" in result) {
            noBrowser = true;
            rendering = false;
          } else downloaded = true;
          return result;
        };

        // Reads the Notion page from Notion's page data after the pause; null once the crawl is cancelled.
        const readNotion = async (address: string): Promise<NotionReadResult | null> => {
          if (!(await pauseThenReport(address))) return null;
          const result = await askingTwiceIfTooMany(
            () => notion.read(address, { signal }),
            (result) => ("problem" in result && isTooMany(result.problem) ? { retryAfter: result.retryAfter } : null),
          );
          downloaded = true;
          return result;
        };

        // Fetches the address after the pause; null once the crawl is cancelled.
        const fetchPage = async (address: string, checkRedirect: (to: URL) => WebProblem | null) => {
          if (!(await pauseThenReport(address))) return null;
          const { result, unchanged } = await getAgain(address, checkRedirect);
          if (result === null) return null;
          downloaded = !unchanged;
          return gotOf(result);
        };

        while (queue.length > 0) {
          const { address, clicks: taken } = queue.shift()!;
          if (reached.has(address)) continue;
          if (items.length >= limit) return ended("stoppedAtLimit");
          const checkRedirect = (to: URL): WebProblem | null => redirectProblem(to, taken, rule, robots);
          // A rendered page, a fetched one, one read from Notion's page data, or why there is none; undefined: to be
          // rendered.
          let got: Got | { problem: WebProblem } | null | undefined;
          // The page's links, when Notion's page data gave them.
          let notionLinks: string[] | undefined;
          const site = new URL(address).origin;
          if (isNotionPage(address) && !notionDownSites.has(site)) {
            const read = await readNotion(address);
            if (read === null) return cancelled();
            if ("unsupported" in read) notionDownSites.add(site);
            else if ("problem" in read && !isTooMany(read.problem)) {
              // A 4xx status is this page's (a page that isn't public, say); anything else is the route's.
              const pagesOwn = read.problem.kind === "status" && read.problem.status < 500;
              if (!pagesOwn) notionDownSites.add(site);
            } else {
              got = renderedOf(address, read, checkRedirect);
              if (!("problem" in read)) notionLinks = read.links;
            }
          } else {
            const straightToBrowser = renderedSites.has(site) && !noBrowser && typeSuggestedBy(address) === "html";
            if (!straightToBrowser) got = await fetchPage(address, checkRedirect);
          }
          if (got === null) return cancelled();
          // A page read from Notion's page data is kept as read, however short.
          const needsRendering = (got: Got): boolean =>
            notionLinks === undefined && !noBrowser && hasNothingReadable(got);
          if (got === undefined || (!("problem" in got) && needsRendering(got))) {
            const result = await render(address);
            if (result === null) return cancelled();
            if ("unavailable" in result) got ??= await fetchPage(address, checkRedirect);
            else {
              got = renderedOf(address, result, checkRedirect);
              if (!("problem" in got) && !hasNothingReadable(got)) renderedSites.add(site);
            }
            if (got === null) return cancelled();
          }
          const item = itemOf(address, got, kept);
          items.push(item);
          if (item.kind === "failed") continue;
          reached.add(item.finalAddress);
          if (item.kind !== "fetched" || "problem" in got) continue;
          const { kind: _kind, ...original } = item;
          await keep?.(original, got.bytes);
          if (item.type !== "html" || !rule.follows(taken)) continue;
          const charset = charsetOfContentType(item.contentType);
          for (const linked of notionLinks ?? extractLinks(got.bytes, item.finalAddress, charset)) {
            const notionKey = notionKeyOf(linked);
            if (seen.has(linked) || seen.has(notionKey)) continue;
            seen.add(linked);
            seen.add(notionKey);
            const url = new URL(linked);
            if (rule.fetches(url, taken + 1) && robots.allows(pathOf(url)) && mayHoldDocument(url)) {
              queue.push({ address: linked, clicks: taken + 1 });
            }
          }
        }
        return ended("done");
      } finally {
        await session.close();
      }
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

// Whether the address is a page of a public Notion site, read from Notion's page data: one naming a page's id.
function isNotionPage(address: string): boolean {
  return isNotionSite(address) && notionPageIdOf(address) !== null;
}

// What a Notion page's addresses have in common, its site and id; else the address itself.
function notionKeyOf(address: string): string {
  const id = isNotionSite(address) ? notionPageIdOf(address) : null;
  return id === null ? address : `notion ${new URL(address).origin} ${id}`;
}

function isTooMany(problem: WebProblem): boolean {
  return problem.kind === "status" && problem.status === 429;
}

// A redirect lands as many clicks from the link as the address redirected.
function redirectProblem(to: URL, clicks: number, rule: ReachRule, robots: Robots): WebProblem | null {
  if (!rule.fetches(to, clicks)) return { kind: "movedOutsideReach", to: to.href };
  if (!robots.allows(pathOf(to))) return { kind: "robotsDisallowed" };
  return null;
}

// What a fetch got: the original, or why there is none (an error status, a type no Document has).
function gotOf(result: WebFetchResult): Got | { problem: WebProblem } {
  if ("problem" in result) return result;
  if (result.status < 200 || result.status >= 300) return { problem: { kind: "status", status: result.status } };
  const type = typeOf(result.finalUrl, result.contentType);
  if (type === null) return { problem: { kind: "unsupportedType", contentType: mimeTypeOf(result.contentType) } };
  const { finalUrl: finalAddress, contentType, validators, bytes } = result;
  return { sha256: sha256Of(bytes), finalAddress, type, contentType, validators, bytes };
}

// The Content-Type a rendered page is kept with.
const renderedContentType = "text/html; charset=utf-8";

// What a render got: the finished page, kept by the hash of its main text (`renderedPageId`), with no validators (the
// shell's say nothing of the page); or why there is none, a browser navigation out of the Reach included.
function renderedOf(
  address: string,
  result: RenderedPage | { problem: WebProblem },
  checkRedirect: (to: URL) => WebProblem | null,
): Got | { problem: WebProblem } {
  if ("problem" in result) return { problem: result.problem };
  const { finalUrl: finalAddress, html } = result;
  const moved = finalAddress === address ? null : checkRedirect(new URL(finalAddress));
  if (moved !== null) return { problem: moved };
  const bytes = new TextEncoder().encode(html);
  const sha256 = renderedPageId(bytes, renderedContentType);
  return { sha256, finalAddress, type: "html", contentType: renderedContentType, validators: {}, bytes };
}

// Whether what was got is a page with nothing readable: fewer than 30 words of main text.
function hasNothingReadable({ type, bytes, contentType }: Got): boolean {
  return type === "html" && readHtmlPage(bytes, charsetOfContentType(contentType)).words < minReadableWords;
}

function itemOf(address: string, got: Got | { problem: WebProblem }, kept: Map<string, string>): CrawlItem {
  if ("problem" in got) return { kind: "failed", address, type: typeSuggestedBy(address), problem: got.problem };
  const { sha256, finalAddress, type, contentType, validators } = got;
  const original = kept.get(sha256);
  if (original !== undefined) return { kind: "duplicate", address, finalAddress, type, sha256, duplicateOf: original };
  kept.set(sha256, address);
  return { kind: "fetched", sha256, address, finalAddress, type, contentType, validators };
}

// How long to wait before asking again a site that answered 429: its Retry-After, in seconds or as a date; 10 s when
// it gave none (or one that can't be read); at most 60 s.
const defaultRetryWaitMs = 10_000;
const maxRetryWaitMs = 60_000;

export function retryWaitMs(retryAfter: string | undefined, now: number): number {
  const value = retryAfter?.trim() ?? "";
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isNaN(ms) ? defaultRetryWaitMs : Math.min(maxRetryWaitMs, Math.max(0, ms));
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

// The Document type of what was fetched: a specific content type first, else the address's extension, else plain
// text; null when it is none of them (an image or a feed, say).
function typeOf(finalAddress: string, contentType: string): DocumentType | null {
  const mime = mimeTypeOf(contentType);
  const byMime = typesByMime[mime];
  if (byMime !== undefined) return byMime;
  const byExtension = documentTypeOf(new URL(finalAddress).pathname);
  if (byExtension !== null) return byExtension;
  return mime === "text/plain" ? "txt" : null;
}

// Whether a linked address may be a page or a supported file: no extension, a page's, or a Document type's. An image
// or an archive, say, is never fetched.
function mayHoldDocument(url: URL): boolean {
  const extension = urlExtension(url);
  return extension === "" || pageExtensions.has(extension) || documentTypeOf(url.pathname) !== null;
}

// The type an address suggests before it is fetched: its extension's, or HTML for a page's address.
function typeSuggestedBy(address: string): DocumentType | null {
  const url = new URL(address);
  const byExtension = documentTypeOf(url.pathname);
  if (byExtension !== null) return byExtension;
  const extension = urlExtension(url);
  return extension === "" || pageExtensions.has(extension) ? "html" : null;
}

// The real waits.
const pause: Sleep = (ms, signal) => {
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
};
