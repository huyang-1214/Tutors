// robots.txt (RFC 9309): which paths of a site the Crawler may fetch. Our own group ("User-agent: Learn & Grill") is
// followed when the site has one, else the `*` group; the longest matching Allow or Disallow rule wins, Allow winning
// a tie, and `*` and `$` work as in the RFC.

export type Robots = {
  // `path` is the address's path with its query string, as in `/guide/page?x=1`.
  allows(path: string): boolean;
};

// The name a site's robots.txt would use for us: our User-Agent without its comment.
const ourAgent = "learn & grill";

type Rule = { allow: boolean; pattern: string; matches: (path: string) => boolean };

export const allowEverything: Robots = { allows: () => true };

export function parseRobots(text: string): Robots {
  // Rules per agent name (lowercased), groups for the same agent merged.
  const groups = new Map<string, Rule[]>();
  let agents: string[] = [];
  // Whether the current group has rules yet: a User-agent line after a rule starts a new group.
  let inRules = false;
  for (const rawLine of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (inRules) agents = [];
      inRules = false;
      agents.push(value.toLowerCase());
      for (const agent of agents) if (!groups.has(agent)) groups.set(agent, []);
    } else if (field === "allow" || field === "disallow") {
      inRules = true;
      // An empty Disallow (or Allow) is no rule at all.
      if (value === "") continue;
      const rule: Rule = { allow: field === "allow", pattern: value, matches: matcherOf(value) };
      for (const agent of agents) groups.get(agent)?.push(rule);
    }
  }
  const rules = groups.get(ourAgent) ?? groups.get("*") ?? [];
  return {
    allows(path) {
      let best: Rule | undefined;
      for (const rule of rules) {
        if (!rule.matches(path)) continue;
        const longer = best === undefined || rule.pattern.length > best.pattern.length;
        const tieWonByAllow = best !== undefined && rule.pattern.length === best.pattern.length && rule.allow;
        if (longer || tieWonByAllow) best = rule;
      }
      return best?.allow ?? true;
    },
  };
}

// A rule's pattern as a test of a path: a prefix match, `*` matching any run of characters and a final `$` the end.
function matcherOf(pattern: string): (path: string) => boolean {
  if (!pattern.includes("*") && !pattern.endsWith("$")) return (path) => path.startsWith(pattern);
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  const regex = new RegExp(`^${source}${anchored ? "$" : ""}`);
  return (path) => regex.test(path);
}
