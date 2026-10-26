// The links a fetched HTML page holds: every `<a href>` and `<area href>`, in the order they appear, resolved against
// the page's address (or its first `<base href>`) and normalised as the Crawler compares addresses. Parsed with
// parse5, as the HTML converter reads pages, so comments, scripts and malformed markup are read as a browser would.
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { normalisedAddress } from "./scope";

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

export function extractLinks(html: string, baseUrl: string): string[] {
  const elements = elementsOf(parse(html));
  const baseHref = elements.find((element) => element.tagName === "base" && hrefOf(element) !== undefined);
  const base = (baseHref === undefined ? null : normalisedAddress(hrefOf(baseHref)!, baseUrl)) ?? baseUrl;
  return elements.flatMap((element) => {
    const href = element.tagName === "a" || element.tagName === "area" ? hrefOf(element) : undefined;
    const address = href === undefined ? null : normalisedAddress(href.trim(), base);
    return address === null ? [] : [address];
  });
}

// Every element in document order. A template's content isn't part of the page, so it isn't looked into.
function elementsOf(node: HtmlNode): HtmlElement[] {
  if (!("childNodes" in node)) return [];
  return node.childNodes.flatMap((child) => ("tagName" in child ? [child, ...elementsOf(child)] : elementsOf(child)));
}

function hrefOf(element: HtmlElement): string | undefined {
  return element.attrs.find((attribute) => attribute.name === "href")?.value;
}
