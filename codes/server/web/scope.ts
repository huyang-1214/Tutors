// A Web link's scope: the pages the Crawler may fetch for it. Same scheme, host and port as the link, and a path under
// the folder `scopeFolderOf` gives (shared/webLinks.ts): `https://x.com/guide/intro.html` covers `https://x.com/guide/…`;
// `https://x.com/docs`, whose last segment has no extension, covers `https://x.com/docs/…` and `/docs` itself.
// Addresses are compared normalised: resolved, without their fragment, query kept.
import { defaultClicks, isWebAddress, scopeFolderOf, type Reach } from "../../shared/webLinks";

export type Scope = { contains(url: URL): boolean };

// What a Web link's Reach lets the Crawler do, for an address found `clicks` clicks from the link (the link itself
// is 0): fetch it, and follow the links on its page.
export type ReachRule = { fetches(url: URL, clicks: number): boolean; follows(clicks: number): boolean };

// Under this address: the link's scope, however many clicks away. Linked from this page: the same scheme, host and
// port as the link (a subdomain is another site), at any path, within `clicks` clicks (2 unless given); a page at
// that many clicks is fetched but its links aren't followed.
export function reachOf(link: URL, reach: Reach, clicks: number = defaultClicks): ReachRule {
  if (reach === "under") {
    const scope = scopeOf(link);
    return { fetches: (url) => scope.contains(url), follows: () => true };
  }
  return {
    fetches: (url, taken) => url.origin === link.origin && taken <= clicks,
    follows: (taken) => taken < clicks,
  };
}

export function scopeOf(link: URL): Scope {
  // The path every page in scope starts with, as in "/guide/" (bar a folder link itself, as "/docs").
  const pathPrefix = scopeFolderOf(link).pathname;
  // A link to a folder without its trailing slash.
  const folderItself = pathPrefix === `${link.pathname}/` ? link.pathname : null;
  return {
    // `URL` lowercases the host and drops a default port, so `origin` compares as the site does.
    contains: (url) =>
      url.origin === link.origin && (url.pathname.startsWith(pathPrefix) || url.pathname === folderItself),
  };
}

// The address `href` names, resolved against `base` and without its fragment; null when it isn't a valid http or https
// address.
export function normalisedAddress(href: string, base: string | URL): string | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (!isWebAddress(url)) return null;
  url.hash = "";
  return url.href;
}
