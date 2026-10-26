// Reading HTML as a browser would, shared by the HTML converter (a page's main text) and the Crawler (a page's links):
// decoding it in its declared charset, and walking the tree parse5 builds of it.
import { html as parse5Html, type DefaultTreeAdapterTypes } from "parse5";

export type HtmlNode = DefaultTreeAdapterTypes.Node;
export type HtmlElement = DefaultTreeAdapterTypes.Element;

export function isElement(node: HtmlNode): node is HtmlElement {
  return "tagName" in node;
}

export function attributeOf(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name)?.value;
}

// Every HTML element passing the test, in document order, not looking inside the ones found. An SVG's `<title>` and
// a template's content aren't the page's.
export function elementsWhere(node: HtmlNode, test: (element: HtmlElement) => boolean): HtmlElement[] {
  if (!("childNodes" in node)) return [];
  return node.childNodes.flatMap((child) => {
    if (!isElement(child) || child.namespaceURI !== parse5Html.NS.HTML) return [];
    return test(child) ? [child] : elementsWhere(child, test);
  });
}

// Every element in document order, inside one another too. A template's content isn't part of the page, so it isn't
// looked into.
export function elementsIn(node: HtmlNode): HtmlElement[] {
  if (!("childNodes" in node)) return [];
  return node.childNodes.flatMap((child) => (isElement(child) ? [child, ...elementsIn(child)] : elementsIn(child)));
}

// The page's text in its declared encoding: a byte-order mark's, else the caller's (from the web server), else a
// `<meta>` one's in the head, else UTF-8. An encoding the platform doesn't know is passed over.
export function decodedHtml(bytes: Uint8Array, charset?: string): string {
  for (const label of [byteOrderMarkEncoding(bytes), charset, metaCharset(bytes)]) {
    const decoder = label === undefined ? null : decoderFor(label);
    if (decoder !== null) return decoder.decode(bytes);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function byteOrderMarkEncoding(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return "utf-8";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  return undefined;
}

// `<meta charset="gbk">` or `<meta http-equiv="Content-Type" content="text/html; charset=gbk">` before the body.
// Read as Latin-1, which keeps every ASCII byte; a page whose bytes read as ASCII can't be UTF-16, so that is UTF-8.
function metaCharset(bytes: Uint8Array): string | undefined {
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 65536));
  const head = start.split(/<\/head\s*>|<body[\s>]/i)[0] ?? "";
  for (const [meta] of head.matchAll(/<meta\b[^>]*>/gi)) {
    const label = /charset\s*=\s*["']?\s*([^\s"';>]+)/i.exec(meta)?.[1];
    if (label === undefined || decoderFor(label) === null) continue;
    return decoderFor(label)?.encoding.startsWith("utf-16") ? "utf-8" : label;
  }
  return undefined;
}

// The platform's decoder for an encoding label ("gbk", "big5", "shift_jis"…), or null for a label it doesn't know.
function decoderFor(label: string): TextDecoder | null {
  try {
    return new TextDecoder(label.trim());
  } catch {
    return null;
  }
}
