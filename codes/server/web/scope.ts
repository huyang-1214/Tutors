// A Web link's scope: the pages the Crawler may fetch for it. Same scheme, host and port as the link, and a path under
// the folder `scopeFolderOf` gives (shared/webLinks.ts): `https://x.com/guide/intro.html` covers `https://x.com/guide/…`;
// `https://x.com/docs`, whose last segment has no extension, covers `https://x.com/docs/…` and `/docs` itself.
// Addresses are compared normalised: resolved, without their fragment, query kept.
import { scopeFolderOf } from "../../shared/webLinks";

export type Scope = {
  // The path every page in scope starts with, as in "/guide/" (bar a folder link itself, as "/docs").
  pathPrefix: string;
  contains(url: URL): boolean;
};

export function scopeOf(link: URL): Scope {
  const pathPrefix = scopeFolderOf(link).pathname;
  // A link to a folder without its trailing slash.
  const folderItself = pathPrefix === `${link.pathname}/` ? link.pathname : null;
  return {
    pathPrefix,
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
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  return url.href;
}
