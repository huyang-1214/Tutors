// The conversion cache: `<cacheDir>/<sha256>-v<converterVersion>/` holds a Document's converted text, so the same
// content is converted once whatever its name and whichever Session drops it. Ingest is its only user.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { documentTypeSchema, type DocumentType } from "../../shared/schemas";

export type ConversionCache = {
  // The converted text of this content as this type, or null when no complete entry holds it.
  read(sha256: string, type: DocumentType): Promise<string | null>;
  store(sha256: string, type: DocumentType, text: string): Promise<void>;
};

const textFile = "text.md";
// Written last: an entry is complete once it exists.
const metaFile = "meta.json";

const metaSchema = z.object({
  sha256: z.string(),
  type: documentTypeSchema,
  converterVersion: z.number(),
  convertedAt: z.iso.datetime(),
});

export function createConversionCache(cacheDir: string, converterVersion: number): ConversionCache {
  const entryFolder = (sha256: string): string => join(cacheDir, `${sha256}-v${converterVersion}`);

  // The entry's metadata, or null when the entry is missing, unfinished or damaged.
  const readMeta = async (folder: string): Promise<z.infer<typeof metaSchema> | null> => {
    try {
      return metaSchema.parse(JSON.parse(await readFile(join(folder, metaFile), "utf8")));
    } catch {
      return null;
    }
  };

  const read = async (sha256: string, type: DocumentType): Promise<string | null> => {
    const folder = entryFolder(sha256);
    const meta = await readMeta(folder);
    // The same bytes dropped as another type were converted differently.
    if (meta === null || meta.type !== type) return null;
    try {
      return await readFile(join(folder, textFile), "utf8");
    } catch {
      return null;
    }
  };

  return {
    read,

    // Built in a temp folder, then renamed into place, so a reader never sees half an entry.
    async store(sha256, type, text) {
      const folder = entryFolder(sha256);
      const temp = `${folder}.${randomUUID()}.tmp`;
      try {
        await mkdir(temp, { recursive: true });
        await writeFile(join(temp, textFile), text);
        const meta = { sha256, type, converterVersion, convertedAt: new Date().toISOString() };
        await writeFile(join(temp, metaFile), `${JSON.stringify(meta, null, 2)}\n`);
        try {
          await rename(temp, folder);
        } catch (error) {
          // Another Session finished the same entry first, which is fine: its text is the same.
          if ((await readMeta(folder)) !== null) return;
          // An unfinished entry left by a crash is in the way: replace it.
          await rm(folder, { recursive: true, force: true });
          try {
            await rename(temp, folder);
          } catch {
            if ((await readMeta(folder)) === null) throw error;
          }
        }
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    },
  };
}
