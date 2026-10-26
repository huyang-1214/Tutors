// The conversion cache: `<cacheDir>/<sha256>-v<converterVersion>/` holds a Document's converted text, and the PDF
// export of a Word or PowerPoint Document, so the same content is converted once whatever its name and whichever
// Session drops it. The version is the Document type's converter's. Ingest is its only user.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isOfficeDocumentType } from "../../shared/fileTypes";
import { documentTypeSchema, type DocumentType } from "../../shared/schemas";
import { renameWithRetries } from "../files";

// What an entry holds: the text, and the PDF export for Word and PowerPoint (null for every other type).
export type CachedConversion = { text: string; pdf: Uint8Array | null };

// Writes the PDF export at `outputPath`, working inside `workFolder`, the entry's temp folder.
export type PdfExport = (workFolder: string, outputPath: string) => Promise<void>;

export type ConversionCache = {
  // What a complete entry holds for this content as this type, or null when there is none.
  read(sha256: string, type: DocumentType): Promise<CachedConversion | null>;
  // Builds the entry, exporting the PDF when `exportPdf` is given, and returns what it holds.
  store(sha256: string, type: DocumentType, text: string, exportPdf?: PdfExport): Promise<CachedConversion>;
};

const textFile = "text.md";
const pdfFile = "export.pdf";
// Written last: an entry is complete once it exists.
const metaFile = "meta.json";

const metaSchema = z.object({
  sha256: z.string(),
  type: documentTypeSchema,
  converterVersion: z.number(),
  convertedAt: z.iso.datetime(),
});

export function createConversionCache(
  cacheDir: string,
  converterVersionOf: (type: DocumentType) => number,
): ConversionCache {
  const entryFolder = (sha256: string, type: DocumentType): string =>
    join(cacheDir, `${sha256}-v${converterVersionOf(type)}`);

  // The entry's metadata, or null when the entry is missing, unfinished or damaged.
  const readMeta = async (folder: string): Promise<z.infer<typeof metaSchema> | null> => {
    try {
      return metaSchema.parse(JSON.parse(await readFile(join(folder, metaFile), "utf8")));
    } catch {
      return null;
    }
  };

  const read = async (sha256: string, type: DocumentType): Promise<CachedConversion | null> => {
    const folder = entryFolder(sha256, type);
    const meta = await readMeta(folder);
    // The same bytes dropped as another type were converted differently.
    if (meta === null || meta.type !== type) return null;
    try {
      const text = await readFile(join(folder, textFile), "utf8");
      // A Word or PowerPoint entry without its PDF export (one made before exports existed) is incomplete.
      const pdf = isOfficeDocumentType(type) ? new Uint8Array(await readFile(join(folder, pdfFile))) : null;
      return { text, pdf };
    } catch {
      return null;
    }
  };

  return {
    read,

    // Built in a temp folder, then renamed into place (retried as every save is), so a reader never sees half an
    // entry.
    async store(sha256, type, text, exportPdf) {
      const folder = entryFolder(sha256, type);
      const temp = `${folder}.${randomUUID()}.tmp`;
      try {
        await mkdir(temp, { recursive: true });
        let pdf: Uint8Array | null = null;
        if (exportPdf !== undefined) {
          await exportPdf(temp, join(temp, pdfFile));
          pdf = new Uint8Array(await readFile(join(temp, pdfFile)));
        }
        await writeFile(join(temp, textFile), text);
        const meta = {
          sha256,
          type,
          converterVersion: converterVersionOf(type),
          convertedAt: new Date().toISOString(),
        };
        await writeFile(join(temp, metaFile), `${JSON.stringify(meta, null, 2)}\n`);
        const built = { text, pdf };
        // Another Session finished the same entry first, which is fine: it holds the same. An entry of another type
        // stays too, so the two types don't keep replacing each other.
        const keptByOthers = async (): Promise<boolean> => {
          const existing = await readMeta(folder);
          return existing !== null && (existing.type !== type || (await read(sha256, type)) !== null);
        };
        try {
          await renameWithRetries(temp, folder);
        } catch (error) {
          if (await keptByOthers()) return built;
          // An unfinished entry left by a crash, or one missing its PDF export, is in the way: replace it.
          await rm(folder, { recursive: true, force: true });
          try {
            await renameWithRetries(temp, folder);
          } catch {
            if (!(await keptByOthers())) throw error;
          }
        }
        return built;
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    },
  };
}
