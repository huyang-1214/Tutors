// A PDF Document's text layer, for the Visual numbers check only: Claude reads the PDF itself, and Ingest's records
// and extracted files don't change. Read lazily the first time a check needs it, so Sessions made before it work too,
// then cached by content as `<cacheDir>/<sha256>-pdf-text-v<version>.txt`, so later Lessons don't read it again.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import { orNullIfMissing, writeTextAtomically } from "../files";

// Bumped whenever the text read changes, so every PDF is read again.
const pdfTextVersion = 1;

export type PdfTexts = {
  // The PDF's text, "" when it has none. `readPdf` gives its bytes, and is only called when the cache has no text yet.
  textOf(sha256: string, readPdf: () => Promise<Uint8Array>): Promise<string>;
};

export function createPdfTexts(cacheDir: string): PdfTexts {
  return {
    async textOf(sha256, readPdf) {
      const entry = join(cacheDir, `${sha256}-pdf-text-v${pdfTextVersion}.txt`);
      const cached = await orNullIfMissing(readFile(entry, "utf8"));
      if (cached !== null) return cached;
      let bytes: Uint8Array;
      try {
        bytes = await readPdf();
      } catch {
        // A copy gone missing or locked by another program: no text this time, and none cached.
        return "";
      }
      const text = await readPdfText(bytes);
      try {
        await writeTextAtomically(entry, text);
      } catch {
        // The cache only saves reading it again: the text is still good.
      }
      return text;
    },
  };
}

// Each page's text layer in order, joined by blank lines. A scan has none, and a PDF that is locked with a password
// or damaged gives none either.
export async function readPdfText(bytes: Uint8Array): Promise<string> {
  try {
    // pdf.js may take over the buffer it is given, so it gets a copy. It logs errors only.
    const pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
    try {
      const { text } = await extractText(pdf, { mergePages: false });
      return text.join("\n\n");
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch {
    return "";
  }
}
