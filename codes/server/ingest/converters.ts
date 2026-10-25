// Converters: turn a Document into Markdown text whose headings label the locations Claude cites (guide §2.4).
import ExcelJS from "exceljs";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import mammoth from "mammoth";
import { posix } from "node:path";
import TurndownService from "turndown";
import type { DocumentType } from "../../shared/schemas";

// The Markdown text of a Document that needs converting. `name` is the Document's name, which titles a CSV's table.
export async function convertToText(name: string, type: DocumentType, bytes: Uint8Array): Promise<string> {
  switch (type) {
    case "docx": {
      const { value: html } = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
      return withFinalNewline(markdownOf(html));
    }
    case "html": {
      // Turndown parses the page as a fragment, which spills the head's title into the text: cut the head first.
      const html = decodeText(bytes).replace(/<head[\s>][\s\S]*?<\/head\s*>/gi, "");
      return withFinalNewline(markdownOf(html, ["script", "style", "head", "title"]));
    }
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

// atx headings and - bullets, with turndown's escaping off: "2 * 3" and snake_case stay as typed.
function markdownOf(html: string, removed: TurndownService.Filter = []): string {
  const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
  turndown.escape = (text) => text;
  turndown.remove(removed);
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
