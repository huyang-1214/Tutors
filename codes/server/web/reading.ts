// Reading a fetched original, by the converters: what it holds (its title, its main text and words), whether it has
// anything to read, and a page rendered in the browser's id. The crawl jobs read each original as it arrives, and a
// Page set reads its pages the same way when it is saved and opened.
import { createHash } from "node:crypto";
import { extensionOf } from "../../shared/fileTypes";
import type { DocumentType } from "../../shared/schemas";
import { minReadableWords } from "../../shared/webLinks";
import { countWords } from "../../shared/words";
import { convertToText, readHtmlPage } from "../ingest/converters";
import { charsetOfContentType } from "./contentType";

// What an original is, as the readers need it: its Document type and its Content-Type as served (for the charset).
type Original = { type: DocumentType; contentType: string };

// What an original holds: its title (an HTML page's, else null), its main text as Markdown (an HTML page's main text,
// a text file's text, a converted file's text) and its words; no text for a PDF (the server doesn't read its text) or
// a file that can't be converted. `name` is the file name a converted file is read under (a CSV's sheet is named
// after it).
export async function contentOf(
  { type, contentType }: Original,
  bytes: Uint8Array,
  name = `file${extensionOf(type)}`,
): Promise<{ title: string | null; text: string | null; words: number | null }> {
  const untitled = (text: string) => ({ title: null, text, words: countWords(text) });
  switch (type) {
    case "html": {
      const { title, text, words } = readHtmlPage(bytes, charsetOfContentType(contentType));
      return { title, text, words };
    }
    case "pdf":
      return { title: null, text: null, words: null };
    case "txt":
    case "md":
      return untitled(new TextDecoder().decode(bytes));
    default:
      try {
        return untitled(await convertToText(name, type, bytes));
      } catch {
        return { title: null, text: null, words: null };
      }
  }
}

// An original's title, word count (null for a PDF, whose text the server doesn't read) and whether it has anything to
// read: a page needs 30 words of main text, any other file a word (a PDF only bytes); a file that can't be converted
// has nothing.
export type Reading = { title: string | null; words: number | null; readable: boolean };

export async function readingOf(original: Original, bytes: Uint8Array): Promise<Reading> {
  const { title, words } = await contentOf(original, bytes);
  switch (original.type) {
    case "html":
      return { title, words, readable: (words ?? 0) >= minReadableWords };
    case "pdf":
      return { title, words, readable: bytes.length > 0 };
    default:
      return { title, words: words ?? 0, readable: (words ?? 0) > 0 };
  }
}

// A page rendered in the browser is known by its main text's hash, not its bytes': its markup changes more often than
// its text, and every page of a site built by JavaScript is fetched as the same shell.
export function renderedPageId(html: Uint8Array, contentType: string): string {
  return sha256Of(readHtmlPage(html, charsetOfContentType(contentType)).text);
}

export function sha256Of(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}
