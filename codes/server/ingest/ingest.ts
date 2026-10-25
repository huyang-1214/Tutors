// Ingest: checks dropped files against the conversion cache and ingests a batch into a Session folder. One
// unsupported, empty or duplicate file, or one that needs a missing Office application, rejects the whole batch
// before anything is written.
import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { documentTypeOf, isConverted, unsupportedTypeProblem } from "../../shared/fileTypes";
import type { DocumentCheck, DocumentType, SessionDocument } from "../../shared/schemas";
import { isWindowsReservedName } from "../../shared/sessionName";
import { DocumentError } from "../errors";
import { createConversionCache, type CachedConversion } from "./conversionCache";
import { convertToText } from "./converters";
import { isOfficeDocumentType, type OfficePdfExporter } from "./officePdfExporter";

export type DroppedDocument = { fileName: string; bytes: Uint8Array };

// A checked and converted batch, not yet in any Session folder.
export type IngestedBatch = {
  documents: SessionDocument[];
  // Writes the Document copies, their extracted text and their PDF exports into the Session folder.
  writeInto(sessionFolder: string): Promise<void>;
};

export type Ingest = {
  // Per file, whether it is read as it is, already converted (by content, under any name) or still to convert.
  check(files: { name: string; sha256: string }[]): Promise<DocumentCheck[]>;
  // Checks the whole batch, then converts what the cache doesn't hold yet. Nothing in a Session is written.
  prepare(dropped: DroppedDocument[]): Promise<IngestedBatch>;
};

export type IngestOptions = {
  cacheDir: string;
  exporter: OfficePdfExporter;
  // Bumped whenever converter output changes, so every Document is converted again.
  converterVersion?: number;
};

export const converterVersion = 2;

type PreparedDocument = { document: SessionDocument; bytes: Uint8Array; conversion: CachedConversion | null };

export function createIngest({
  cacheDir,
  exporter,
  converterVersion: version = converterVersion,
}: IngestOptions): Ingest {
  const cache = createConversionCache(cacheDir, version);

  // Why a Word or PowerPoint file can't be ingested on this machine, or null when its Office application is there.
  const missingOfficeProblem = async (type: DocumentType): Promise<string | null> => {
    if (!isOfficeDocumentType(type)) return null;
    const application = await exporter.missingApplication(type);
    return application === null
      ? null
      : `Microsoft ${application} isn't installed, and it's needed to export the file to PDF`;
  };

  // Converts the Document to text, and a Word or PowerPoint one to PDF too, then caches both.
  const convert = async (document: SessionDocument, bytes: Uint8Array): Promise<CachedConversion> => {
    const { name, type, sha256 } = document;
    let text: string;
    try {
      text = await convertToText(name, type, bytes);
    } catch (error) {
      // A damaged or mislabelled file, such as a renamed ZIP: the batch is rejected like any unusable file.
      throw new DocumentError(`${name} couldn't be converted to text.`, { cause: error });
    }
    if (!isOfficeDocumentType(type)) return cache.store(sha256, type, text);
    // Office opens a copy inside the cache's temp folder, never the original or the Session's copy.
    const exportPdf = async (workFolder: string, outputPath: string): Promise<void> => {
      const copy = join(workFolder, `source.${type}`);
      await writeFile(copy, bytes);
      try {
        await exporter.exportPdf(copy, outputPath, type);
      } catch (error) {
        throw new DocumentError(`${name} couldn't be exported to PDF.`, { cause: error });
      } finally {
        await rm(copy, { force: true });
      }
    };
    return cache.store(sha256, type, text, exportPdf);
  };

  return {
    async check(files) {
      return Promise.all(
        files.map(async ({ name, sha256 }): Promise<DocumentCheck> => {
          const type = documentTypeOf(name);
          if (type === null) return { name, conversion: "none", problem: unsupportedTypeProblem };
          if (!isConverted(type)) return { name, conversion: "none" };
          if ((await cache.read(sha256, type)) !== null) return { name, conversion: "cached" };
          // Only a file still to convert needs Office: a cached one has its PDF export already.
          const problem = await missingOfficeProblem(type);
          return problem === null ? { name, conversion: "needed" } : { name, conversion: "needed", problem };
        }),
      );
    },

    async prepare(dropped) {
      const planned: PreparedDocument[] = [];
      for (const { document, bytes } of planDocuments(dropped)) {
        const conversion = isConverted(document.type) ? await cache.read(document.sha256, document.type) : null;
        planned.push({ document, bytes, conversion });
      }
      // A file Office can't export rejects the whole batch, before anything is converted.
      for (const { document, conversion } of planned) {
        if (conversion !== null || !isConverted(document.type)) continue;
        const problem = await missingOfficeProblem(document.type);
        if (problem !== null) throw new DocumentError(`${document.name} can't be used: ${problem}.`);
      }
      const prepared: PreparedDocument[] = [];
      for (const { document, bytes, conversion: cached } of planned) {
        const conversion = isConverted(document.type) ? (cached ?? (await convert(document, bytes))) : null;
        prepared.push({ document: withConvertedPaths(document, conversion), bytes, conversion });
      }
      return {
        documents: prepared.map(({ document }) => document),
        async writeInto(sessionFolder) {
          await mkdir(join(sessionFolder, "docs"), { recursive: true });
          for (const { document, bytes, conversion } of prepared) {
            await writeFile(join(sessionFolder, document.path), bytes);
            if (conversion === null || document.extractedPath === undefined) continue;
            await mkdir(join(sessionFolder, "docs", "extracted"), { recursive: true });
            await writeFile(join(sessionFolder, document.extractedPath), conversion.text);
            if (conversion.pdf !== null && document.pdfExportPath !== undefined) {
              await writeFile(join(sessionFolder, document.pdfExportPath), conversion.pdf);
            }
          }
        },
      };
    },
  };
}

// The Session record's paths of a converted Document's extracted text and PDF export, under `docs/extracted/`.
function withConvertedPaths(document: SessionDocument, conversion: CachedConversion | null): SessionDocument {
  if (conversion === null) return document;
  const extractedPath = `docs/extracted/${document.name}.md`;
  if (conversion.pdf === null) return { ...document, extractedPath };
  return { ...document, extractedPath, pdfExportPath: `docs/extracted/${document.name}.pdf` };
}

// Names and checks the copies of a dropped batch. One unsupported, empty or duplicate file rejects the whole batch.
function planDocuments(dropped: DroppedDocument[]): { document: SessionDocument; bytes: Uint8Array }[] {
  if (dropped.length === 0) throw new DocumentError("Add at least one document.");
  const usedNames = new Set<string>();
  const nameByHash = new Map<string, string>();
  return dropped.map(({ fileName, bytes }) => {
    const safeName = safeDocumentName(fileName);
    const type = documentTypeOf(safeName);
    if (type === null) throw new DocumentError(`${safeName} can't be used: ${unsupportedTypeProblem}.`);
    if (bytes.length === 0) throw new DocumentError(`${safeName} is empty.`);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const sameContent = nameByHash.get(sha256);
    if (sameContent !== undefined) throw new DocumentError(`${safeName} has the same content as ${sameContent}.`);
    nameByHash.set(sha256, safeName);
    const name = unusedName(safeName, usedNames);
    usedNames.add(name.toLowerCase());
    return { document: { name, type, path: `docs/${name}`, sha256 }, bytes };
  });
}

// The base name only, without characters Windows forbids, trailing dots or spaces, or a reserved device name.
function safeDocumentName(fileName: string): string {
  const name = (fileName.split(/[\\/]/).pop() ?? "")
    // eslint-disable-next-line no-control-regex -- control characters are exactly what must go
    .replace(/[\u0000-\u001f<>:"|?*]/g, "_")
    .replace(/[ .]+$/, "");
  if (name === "") return "_";
  return isWindowsReservedName(name) ? `_${name}` : name;
}

// `name (2).ext`, `name (3).ext`… when the name is already used (case-insensitively, as Windows compares).
function unusedName(name: string, usedNames: ReadonlySet<string>): string {
  const dot = name.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let copy = 1; ; copy++) {
    const candidate = copy === 1 ? name : `${stem} (${copy})${extension}`;
    if (!usedNames.has(candidate.toLowerCase())) return candidate;
  }
}
