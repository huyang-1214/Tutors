// Converters: turn a Document into Markdown text whose headings label the locations Claude cites (guide §2.4).
import ExcelJS from "exceljs";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import mammoth from "mammoth";
import { posix } from "node:path";
import { defaultTreeAdapter, html as parse5Html, parse, serialize, serializeOuter } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";
import TurndownService from "turndown";
import type { DocumentType } from "../../shared/schemas";
import { countWords } from "../../shared/words";

// The Markdown text of a Document that needs converting. `name` is the Document's name, which titles a CSV's table;
// `charset` is an HTML page's encoding as its web server declared it.
export async function convertToText(
  name: string,
  type: DocumentType,
  bytes: Uint8Array,
  charset?: string,
): Promise<string> {
  switch (type) {
    case "docx": {
      const { value: html } = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
      return withFinalNewline(markdownOf(html));
    }
    case "html":
      return readHtmlPage(bytes, charset).text;
    case "pptx":
      return deckText(bytes);
    case "xlsx":
      return sheetsText(await workbookSheets(bytes));
    case "csv":
      return sheetsText([{ name: name.replace(/\.[^.]*$/, ""), rows: csvRows(decodeText(bytes)) }]);
    default:
      throw new Error(`${type} Documents aren't converted.`);
  }
}

// An element of a part parsed with `preserveOrder`: `{ [tag]: children, ":@": attributes }`, or `{ "#text": text }`.
type XmlNode = Record<string, unknown>;

// Whitespace is kept (`trimValues: false`), or the words of neighbouring runs glue together; values stay strings.
const xmlParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "",
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
});

// A `## Slide N` section per slide in the presentation's order, then the slide's speaker notes as `**Notes:**`.
// Hidden slides are kept, so slide N is page N of the PDF export too.
async function deckText(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const part = async (path: string): Promise<XmlNode[]> => {
    const file = zip.file(path);
    if (file === null) throw new Error(`The deck has no ${path}.`);
    return xmlParser.parse(await file.async("string")) as XmlNode[];
  };
  // A part's relationships by id: the type's last word and the target part's path in the package.
  const relationshipsOf = async (path: string): Promise<Map<string, { type: string; target: string }>> => {
    const folder = posix.dirname(path);
    const relationshipsPath = `${folder}/_rels/${posix.basename(path)}.rels`;
    const relationships = new Map<string, { type: string; target: string }>();
    if (zip.file(relationshipsPath) === null) return relationships;
    for (const node of elementsNamed(await part(relationshipsPath), "Relationship")) {
      const { Id, Type, Target, TargetMode } = attributesOf(node);
      if (Id === undefined || Type === undefined || Target === undefined || TargetMode === "External") continue;
      const target = Target.startsWith("/") ? Target.slice(1) : posix.join(folder, Target);
      relationships.set(Id, { type: Type.slice(Type.lastIndexOf("/") + 1), target });
    }
    return relationships;
  };

  const presentation = "ppt/presentation.xml";
  const slides = await relationshipsOf(presentation);
  const sections: string[] = [];
  for (const slideId of elementsNamed(await part(presentation), "p:sldId")) {
    const slidePath = slides.get(attributesOf(slideId)["r:id"] ?? "")?.target;
    if (slidePath === undefined) continue;
    const lines = [`## Slide ${sections.length + 1}`, ...paragraphsOf(await part(slidePath))];
    const notesPath = [...(await relationshipsOf(slidePath)).values()].find(
      ({ type }) => type === "notesSlide",
    )?.target;
    const [firstNote, ...otherNotes] = notesPath === undefined ? [] : paragraphsOf(await part(notesPath));
    if (firstNote !== undefined) lines.push(`**Notes:** ${firstNote}`, ...otherNotes);
    sections.push(lines.join("\n\n"));
  }
  return `${sections.join("\n\n")}\n`;
}

// The text of every non-empty paragraph, in document order: all its runs joined as they are, a line break as one.
// The slide-number placeholder is left out: on a notes page it is a lone paragraph holding just the number.
function paragraphsOf(nodes: XmlNode[]): string[] {
  const paragraphs: string[] = [];
  const visit = (node: XmlNode): void => {
    const tag = tagOf(node);
    if (tag === "p:sp" && elementsNamed([node], "p:ph").some((ph) => attributesOf(ph).type === "sldNum")) return;
    if (tag === "a:p") {
      const text = paragraphText(childrenOf(node)).trim();
      if (text !== "") paragraphs.push(text);
      return;
    }
    childrenOf(node).forEach(visit);
  };
  nodes.forEach(visit);
  return paragraphs;
}

// One paragraph's text: its runs' text joined as it is, a line break as "\n", nested elements read through.
function paragraphText(nodes: XmlNode[]): string {
  return nodes
    .map((node) => {
      const tag = tagOf(node);
      if (tag === "a:br") return "\n";
      if (tag === "a:t")
        return childrenOf(node)
          .map((child) => String(child["#text"] ?? ""))
          .join("");
      return paragraphText(childrenOf(node));
    })
    .join("");
}

// Every element with this tag, in document order, not looking inside the ones found.
function elementsNamed(nodes: XmlNode[], tag: string): XmlNode[] {
  return nodes.flatMap((node) => (tagOf(node) === tag ? [node] : elementsNamed(childrenOf(node), tag)));
}

// An element's tag, such as "a:p", or undefined for a text node.
function tagOf(node: XmlNode): string | undefined {
  return Object.keys(node).find((key) => key !== ":@");
}

// An element's child nodes, in document order; none for a text node.
function childrenOf(node: XmlNode): XmlNode[] {
  const tag = tagOf(node);
  const children = tag === undefined ? undefined : node[tag];
  return Array.isArray(children) ? (children as XmlNode[]) : [];
}

// An element's attributes by their full name, such as "r:id".
function attributesOf(node: XmlNode): Record<string, string | undefined> {
  return (node[":@"] ?? {}) as Record<string, string | undefined>;
}

// A spreadsheet's sheet, or a CSV file as one sheet: its name and its rows of cell texts.
type Sheet = { name: string; rows: string[][] };

// Every sheet's rows of cell texts, in workbook order.
async function workbookSheets(bytes: Uint8Array): Promise<Sheet[]> {
  const workbook = new ExcelJS.Workbook();
  // exceljs's own Buffer type lags behind Node's.
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  return workbook.worksheets.map((worksheet) => {
    const rows: string[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let column = 1; column <= row.cellCount; column++) cells.push(cellText(row.getCell(column).value));
      rows.push(cells);
    });
    return { name: worksheet.name, rows };
  });
}

// What a cell shows: a formula's result, rich text runs joined, dates as ISO (the day alone at midnight).
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19);
  }
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value !== "object") return String(value);
  if ("richText" in value) return value.richText.map((run) => run.text).join("");
  if ("formula" in value || "sharedFormula" in value) return cellText(value.result ?? null);
  if ("error" in value) return value.error;
  if ("hyperlink" in value) return cellText(value.text);
  return "";
}

// RFC 4180 records: commas between fields, CRLF (or LF) between records, and a quoted field may hold commas, line
// breaks and doubled quotes. A final line break ends the last record rather than starting an empty one.
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      rows.push([...row, field]);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) rows.push([...row, field]);
  return rows;
}

// A `## Sheet: <name>` Markdown table per sheet that holds anything; the first row is the header.
function sheetsText(sheets: Sheet[]): string {
  const sections: string[] = [];
  for (const { name, rows } of sheets) {
    const filled = rows.map(withoutTrailingBlanks).filter((cells) => cells.length > 0);
    if (filled.length === 0) continue;
    const width = Math.max(...filled.map((cells) => cells.length));
    const line = (cells: string[]): string =>
      `| ${Array.from({ length: width }, (_, index) => tableCell(cells[index] ?? "")).join(" | ")} |`;
    const [header = [], ...body] = filled;
    sections.push(
      [`## Sheet: ${name}`, "", line(header), line(Array<string>(width).fill("---")), ...body.map(line)].join("\n"),
    );
  }
  return sections.length === 0 ? "" : `${sections.join("\n\n")}\n`;
}

// A row without its blank cells at the end, so a sheet's table is only as wide as its text.
function withoutTrailingBlanks(cells: string[]): string[] {
  let end = cells.length;
  while (end > 0 && cells[end - 1]!.trim() === "") end--;
  return cells.slice(0, end);
}

// A pipe would end the cell and a line break the row.
function tableCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r\n|\r|\n/g, "<br>");
}

// An HTML page read for its main text, whether fetched or dropped in.
export type HtmlPage = {
  // The page's `<title>`, else its main text's first heading; null when it has neither.
  title: string | null;
  // The Document's text: the title as a `#` heading, then the main text as Markdown.
  text: string;
  // The main text's word count (`countWords`, so a Han character is a word), Markdown marks left out.
  words: number;
};

type HtmlNode = DefaultTreeAdapterTypes.Node;
type HtmlElement = DefaultTreeAdapterTypes.Element;

// Never part of the main text: the site's menus and sidebars, forms, and what isn't text at all.
const droppedElements = new Set([
  "nav",
  "aside",
  "form",
  "script",
  "style",
  "noscript",
  "iframe",
  "svg",
  "template",
  "button",
  "input",
  "select",
  "textarea",
]);
const droppedRoles = new Set(["navigation", "banner", "contentinfo"]);
// A header or footer inside one of these is the section's own, not the site's banner or footer (as ARIA reads them).
const sectioningElements = new Set(["article", "aside", "main", "nav", "section"]);
const headings = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

// The page's main text: `<main>` (or role main), else its articles, else its body; the site's menus, header, footer,
// sidebars and forms dropped; images as their alt text. The title heads the text unless the main text's first heading
// already says it.
export function readHtmlPage(bytes: Uint8Array, charset?: string): HtmlPage {
  const document = parse(decodedHtml(bytes, charset));
  const body = elementsWhere(document, (element) => element.tagName === "body")[0];
  const main = body === undefined ? undefined : elementsWhere(body, isMain)[0];
  const articles = body === undefined ? [] : elementsWhere(body, (element) => element.tagName === "article");
  const roots = main !== undefined ? [main] : articles.length > 0 ? articles : body === undefined ? [] : [body];
  for (const root of roots) keepMainText(root, textOf(root).length);

  const mainText = markdownOf(roots.map((root) => (root === body ? serialize(root) : serializeOuter(root))).join(""));
  const firstHeading = roots.flatMap((root) => elementsWhere(root, (element) => headings.has(element.tagName)))[0];
  const headingText = firstHeading === undefined ? "" : collapsed(textOf(firstHeading));
  const titleElement = elementsWhere(document, (element) => element.tagName === "title")[0];
  const title = (titleElement === undefined ? "" : collapsed(textOf(titleElement))) || headingText;
  const titleHeading = title === "" || title === headingText ? [] : [`# ${title}`];
  return {
    title: title === "" ? null : title,
    text: withFinalNewline([...titleHeading, mainText].filter((part) => part !== "").join("\n\n")),
    words: countWords(mainText.replace(/(^|\s)[-#>*+|=_`~:]+(?=\s|$)/g, "$1")),
  };
}

// Drops what isn't main text from inside the root and puts images' alt text in their place. A form holding most of
// the root's text wraps the whole page (as ASP.NET pages do), so only its controls go.
function keepMainText(root: HtmlElement, rootLength: number): void {
  for (const child of [...root.childNodes]) {
    if (child.nodeName === "#comment") defaultTreeAdapter.detachNode(child);
    if (!isElement(child)) continue;
    const wrapsPage = child.tagName === "form" && textOf(child).length * 2 > rootLength;
    if (isDropped(child) && !wrapsPage) defaultTreeAdapter.detachNode(child);
    else if (child.tagName === "img") {
      const alt = collapsed(attributeOf(child, "alt") ?? "");
      // Spaced, so the description never runs into the words around the image.
      if (alt !== "") defaultTreeAdapter.insertTextBefore(root, ` ${alt} `, child);
      defaultTreeAdapter.detachNode(child);
    } else keepMainText(child, rootLength);
  }
}

function isDropped(element: HtmlElement): boolean {
  if (droppedElements.has(element.tagName) || droppedRoles.has(attributeOf(element, "role") ?? "")) return true;
  if (element.tagName !== "header" && element.tagName !== "footer") return false;
  for (let parent = element.parentNode; parent !== null && isElement(parent); parent = parent.parentNode) {
    if (sectioningElements.has(parent.tagName)) return false;
  }
  return true;
}

function isMain(element: HtmlElement): boolean {
  return element.tagName === "main" || attributeOf(element, "role") === "main";
}

// Every HTML element passing the test, in document order, not looking inside the ones found. An SVG's `<title>` and
// a template's content aren't the page's.
function elementsWhere(node: HtmlNode, test: (element: HtmlElement) => boolean): HtmlElement[] {
  if (!("childNodes" in node)) return [];
  return node.childNodes.flatMap((child) => {
    if (!isElement(child) || child.namespaceURI !== parse5Html.NS.HTML) return [];
    return test(child) ? [child] : elementsWhere(child, test);
  });
}

function isElement(node: HtmlNode): node is HtmlElement {
  return "tagName" in node;
}

function attributeOf(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name)?.value;
}

// The text inside the node, scripts and styles left out.
function textOf(node: HtmlNode): string {
  if (node.nodeName === "#text" && "value" in node) return node.value;
  if (isElement(node) && (node.tagName === "script" || node.tagName === "style")) return "";
  return "childNodes" in node ? node.childNodes.map(textOf).join("") : "";
}

function collapsed(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// The page's text in its declared encoding: a byte-order mark's, else the caller's (from the web server), else a
// `<meta>` one's in the head, else UTF-8. An encoding the platform doesn't know is passed over.
function decodedHtml(bytes: Uint8Array, charset?: string): string {
  for (const label of [byteOrderMarkEncoding(bytes), charset, metaCharset(bytes)]) {
    const decoder = label === undefined ? null : decoderFor(label);
    if (decoder !== null) return decoder.decode(bytes);
  }
  return decodeText(bytes);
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

// The charset a Content-Type header declares, such as "gbk" in "text/html; charset=gbk".
export function charsetOfContentType(contentType: string): string | undefined {
  return /;\s*charset\s*=\s*"?([^\s";]+)/i.exec(contentType)?.[1];
}

// atx headings and - bullets, with turndown's escaping off: "2 * 3" and snake_case stay as typed.
function markdownOf(html: string): string {
  const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
  turndown.escape = (text) => text;
  return turndown.turndown(html);
}

// UTF-8 text, without a byte-order mark (the decoder drops it).
function decodeText(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

// The extracted text ends with a line break, like every text file the app writes.
function withFinalNewline(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}
