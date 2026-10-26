// Web link facts the server's Crawler and crawl API and the new-Session form all go by.

// How many items a crawl fetches at most, unless the learner changes it, and the most it may be raised to.
export const defaultMaxPages = 50;
export const maxMaxPages = 200;

// A web page whose main text has fewer words has nothing readable: a login page, or one built by JavaScript.
export const minReadableWords = 30;

// Above this many words of ticked pages, the new-Session form warns that Claude may not read them all.
export const largeCrawlWords = 150_000;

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
