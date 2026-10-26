// The links a fetched HTML page holds: every `<a href>` and `<area href>`, in the order they appear, resolved against
// the page's address (or its `<base href>`) and normalised as the Crawler compares addresses. A small tokenizer of
// our own, not an HTML parser: comments, scripts and styles are skipped, and only the few entities an address uses
// are decoded.
import { normalisedAddress } from "./scope";

const ignoredSections = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>/gi;
const tagWithHref = /<(a|area|base)\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

export function extractLinks(html: string, baseUrl: string): string[] {
  const markup = html.replace(ignoredSections, " ");
  let base = baseUrl;
  const links: string[] = [];
  for (const match of markup.matchAll(tagWithHref)) {
    const href = decodeEntities((match[2] ?? match[3] ?? match[4] ?? "").trim());
    if (match[1]!.toLowerCase() === "base") {
      base = normalisedAddress(href, baseUrl) ?? base;
      continue;
    }
    const address = normalisedAddress(href, base);
    if (address !== null) links.push(address);
  }
  return links;
}

const namedEntities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (!name.startsWith("#")) return namedEntities[name.toLowerCase()] ?? entity;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}
