// A Web link's Reach: how far the Crawler follows it on its own site, Under this address (the link's scope, see
// scope.ts) or Linked from this page (up to a number of clicks away).
import { defaultClicks, type Reach } from "../../shared/webLinks";
import { scopeOf } from "./scope";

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
