// A Web link's scope: the pages the Crawler may fetch for it. Same scheme, host and port as the link, and a path that
// starts with the link's path up to and including its last "/": `https://x.com/guide/intro.html` covers
// `https://x.com/guide/…`. Addresses are compared normalised: resolved, without their fragment, query kept.

export type Scope = {
  // The path every page in scope starts with, as in "/guide/".
  pathPrefix: string;
  contains(url: URL): boolean;
};

export function scopeOf(link: URL): Scope {
  const pathPrefix = link.pathname.slice(0, link.pathname.lastIndexOf("/") + 1) || "/";
  return {
    pathPrefix,
    // `URL` lowercases the host and drops a default port, so `origin` compares as the site does.
    contains: (url) => url.origin === link.origin && url.pathname.startsWith(pathPrefix),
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
