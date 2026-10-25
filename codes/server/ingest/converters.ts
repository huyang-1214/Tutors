// Converters: turn a Document into Markdown text whose headings label the locations Claude cites (guide §2.4).
import ExcelJS from "exceljs";
import mammoth from "mammoth";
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
    case "xlsx":
      return sheetsText(await workbookSheets(bytes));
    case "csv":
      return sheetsText([{ name: name.replace(/\.[^.]*$/, ""), rows: csvRows(decodeText(bytes)) }]);
    default:
      throw new Error(`${type} Documents aren't converted.`);
  }
}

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

function withFinalNewline(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}
