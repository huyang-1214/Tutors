// The links a fetched HTML page holds: every `<a href>` and `<area href>`, in the order they appear, resolved against
// the page's address (or its first `<base href>`) and normalised as the Crawler compares addresses. The page is read
// in its declared charset and parsed with parse5, as the HTML converter reads pages, so non-ASCII links, comments,
// scripts and malformed markup are read as a browser would.
import { parse } from "parse5";
import { attributeOf, decodedHtml, elementsIn } from "../ingest/html";
import { normalisedAddress } from "./scope";

// `charset`: the page's encoding as its web server declared it.
export function extractLinks(bytes: Uint8Array, baseUrl: string, charset?: string): string[] {
  const elements = elementsIn(parse(decodedHtml(bytes, charset)));
  const baseHref = elements.find((element) => element.tagName === "base" && attributeOf(element, "href") !== undefined);
  const base = (baseHref === undefined ? null : normalisedAddress(attributeOf(baseHref, "href")!, baseUrl)) ?? baseUrl;
  return elements.flatMap((element) => {
    const href = element.tagName === "a" || element.tagName === "area" ? attributeOf(element, "href") : undefined;
    const address = href === undefined ? null : normalisedAddress(href.trim(), base);
    return address === null ? [] : [address];
  });
}
