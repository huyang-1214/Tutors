// Web link facts the server's Crawler and crawl API and the new-Session form all go by.
import type { WebProblem } from "./schemas";

// How many items a crawl fetches at most, unless the learner changes it, and the most it may be raised to.
export const defaultMaxPages = 50;
export const maxMaxPages = 200;

// A Web link's Reach: Under this address (pages whose address starts with the link's folder) or Linked from this page
// (pages on its site reached by following links from it, up to `clicks` clicks away: 1–3, 2 unless the learner
// changes it).
export const reaches = ["under", "linked"] as const;
export type Reach = (typeof reaches)[number];
export const defaultClicks = 2;
export const maxClicks = 3;

// A web page whose main text has fewer words has nothing readable: a login page, or one built by JavaScript.
export const minReadableWords = 30;

// Above this many words of ticked pages, the new-Session form warns that Claude may not read them all.
export const largeCrawlWords = 150_000;

// Whether an address is http or https: the only web addresses the app fetches, or keeps for a link.
export function isWebAddress(url: URL): boolean {
  return url.protocol === "http:" || url.protocol === "https:";
}

// A Web link as an address, or why it can't be crawled at all: it isn't an address, or isn't http or https.
export function parseWebLink(
  link: string,
): URL | { problem: Extract<WebProblem, { kind: "invalidLink" | "notHttp" }> } {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { problem: { kind: "invalidLink" } };
  }
  return isWebAddress(url) ? url : { problem: { kind: "notHttp" } };
}

// The Reach suggested for an address as it is typed: Linked from this page for a Notion page (`*.notion.site`, whose
// pages all sit at the site's top) or an address whose path doesn't end in "/" (a page, not a folder); Under this
// address for a folder. Null while it isn't a web address yet.
export function suggestedReach(address: string): Reach | null {
  const url = parseWebLink(address);
  if ("problem" in url) return null;
  return url.hostname.endsWith(".notion.site") || !url.pathname.endsWith("/") ? "linked" : "under";
}

// The extension of an address's last path segment, lowercased ("" when it has none).
export function urlExtension(url: URL): string {
  const segment = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
  return /\.[a-z0-9]{1,8}$/i.exec(segment)?.[0].toLowerCase() ?? "";
}

// The folder a Web link's scope covers, as an address (no query or fragment): the link's path up to and including its
// last "/" (`https://x.com/guide/intro.html` covers `https://x.com/guide/`), except that a last segment with no
// extension names a folder itself (`https://x.com/docs` covers `https://x.com/docs/`, and the link itself).
export function scopeFolderOf(link: URL): URL {
  const { pathname } = link;
  const upToSlash = pathname.slice(0, pathname.lastIndexOf("/") + 1) || "/";
  const isFolder = pathname !== upToSlash && urlExtension(link) === "";
  return new URL(isFolder ? `${pathname}/` : upToSlash, link.origin);
}
