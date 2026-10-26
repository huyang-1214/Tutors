import { describe, expect, it } from "vitest";
import { parseRobots } from "./robots";

describe("robots.txt rules", () => {
  it("allows everything when there are no rules", () => {
    const robots = parseRobots("");
    expect(robots.allows("/guide/intro.html")).toBe(true);
  });

  it("follows the `*` group's Disallow prefixes", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /private/\nDisallow: /tmp\n");
    expect(robots.allows("/private/notes.html")).toBe(false);
    expect(robots.allows("/tmp")).toBe(false);
    expect(robots.allows("/tmpfiles/a.html")).toBe(false);
    expect(robots.allows("/guide/intro.html")).toBe(true);
  });

  it("disallows the whole site with `Disallow: /`", () => {
    expect(parseRobots("User-agent: *\nDisallow: /\n").allows("/")).toBe(false);
  });

  it("treats an empty Disallow as no rule", () => {
    expect(parseRobots("User-agent: *\nDisallow:\n").allows("/anything")).toBe(true);
  });

  it("lets the longest matching rule win, Allow winning a tie", () => {
    const robots = parseRobots(
      "User-agent: *\nDisallow: /docs/\nAllow: /docs/public/\nDisallow: /same\nAllow: /same\n",
    );
    expect(robots.allows("/docs/secret.html")).toBe(false);
    expect(robots.allows("/docs/public/page.html")).toBe(true);
    expect(robots.allows("/same/page")).toBe(true);
  });

  it("ignores groups for other crawlers", () => {
    const robots = parseRobots("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\n");
    expect(robots.allows("/guide/")).toBe(true);
    expect(robots.allows("/private/")).toBe(false);
  });

  it("follows our own group instead of `*` when there is one, whatever its case", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /\n\nUser-agent: learn & grill\nDisallow: /private/\n");
    expect(robots.allows("/guide/")).toBe(true);
    expect(robots.allows("/private/")).toBe(false);
  });

  it("shares one group between consecutive User-agent lines and merges groups for the same agent", () => {
    const robots = parseRobots(
      "User-agent: Googlebot\nUser-agent: *\nDisallow: /a/\n\nUser-agent: Bingbot\nDisallow: /b/\n\nUser-agent: *\nDisallow: /c/\n",
    );
    expect(robots.allows("/a/")).toBe(false);
    expect(robots.allows("/b/")).toBe(true);
    expect(robots.allows("/c/")).toBe(false);
  });

  it("ignores comments, unknown lines, blank lines, case and Windows line ends", () => {
    const robots = parseRobots(
      "\uFEFF# our rules\r\nuser-AGENT: * # everyone\r\nCrawl-delay: 10\r\n\r\nDISALLOW: /private/ # keep out\r\nSitemap: https://x.com/s.xml\r\n",
    );
    expect(robots.allows("/private/a")).toBe(false);
    expect(robots.allows("/public/a")).toBe(true);
  });

  it("supports `*` wildcards and the `$` end anchor", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /*.pdf$\nDisallow: /search*q=\n");
    expect(robots.allows("/guide/manual.pdf")).toBe(false);
    expect(robots.allows("/guide/manual.pdf?x=1")).toBe(true);
    expect(robots.allows("/search?q=rain")).toBe(false);
    expect(robots.allows("/search")).toBe(true);
  });

  it("matches the query string as part of the path", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /page?print\n");
    expect(robots.allows("/page?print=1")).toBe(false);
    expect(robots.allows("/page")).toBe(true);
  });

  it("ignores rules before any User-agent line", () => {
    expect(parseRobots("Disallow: /\nUser-agent: *\nDisallow: /x/\n").allows("/guide/")).toBe(true);
  });
});
