// Ingest: checks dropped files against the conversion cache and ingests a batch into a Session folder. One
// unsupported, empty or duplicate file, or one that needs a missing Office application, rejects the whole batch
// before anything is written.
import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { documentTypeOf, isConverted, isOfficeDocumentType, unsupportedTypeProblem } from "../../shared/fileTypes";
import type { DocumentCheck, DocumentRef, DocumentType, SessionDocument } from "../../shared/schemas";
import { isWindowsReservedName } from "../../shared/sessionName";
import { DocumentError } from "../errors";
import { createConversionCache, type CachedConversion } from "./conversionCache";
import { convertToText } from "./converters";
import type { OfficePdfExporter } from "./officePdfExporter";

// A fetched page or linked file has the `address` it was fetched from and, for an HTML page, the `charset` its web
// server declared.
export type DroppedDocument = { fileName: string; bytes: Uint8Array; charset?: string; address?: string };

// A checked and converted batch, not yet in any Session folder.
export type IngestedBatch = {
  documents: SessionDocument[];
  // Writes the Document copies, their extracted text and their PDF exports into the Session folder.
  writeInto(sessionFolder: string): Promise<void>;
};

export type Ingest = {
  // Per file, whether it is read as it is, already converted (by content, under any name) or still to convert.
  check(files: DocumentRef[]): Promise<DocumentCheck[]>;
  // Checks the whole batch, then converts what the cache doesn't hold yet. Nothing in a Session is written.
  prepare(dropped: DroppedDocument[]): Promise<IngestedBatch>;
};

export type IngestOptions = {
  cacheDir: string;
  exporter: OfficePdfExporter;
  // Versions over `converterVersions`, as after a bump.
  converterVersions?: ConverterVersions;
};

export type ConverterVersions = Partial<Record<DocumentType, number>>;

// Each converter's version, bumped whenever its output changes so its type's Documents, and only those, are converted
// again. HTML is at 3: a page's main text only, under its title. Types read as they are aren't cached.
export const converterVersions = { docx: 2, pptx: 2, xlsx: 2, csv: 2, html: 3 } satisfies ConverterVersions;

type PlannedDocument = { document: SessionDocument; bytes: Uint8Array; charset?: string };
type PreparedDocument = PlannedDocument & { conversion: CachedConversion | null };

export function createIngest({ cacheDir, exporter, converterVersions: bumped = {} }: IngestOptions): Ingest {
  const versions: ConverterVersions = { ...converterVersions, ...bumped };
  const cache = createConversionCache(cacheDir, (type) => versions[type] ?? 0);

  // Why a Word or PowerPoint file can't be ingested on this machine, or null when its Office application is there.
  const missingOfficeProblem = async (type: DocumentType): Promise<string | null> => {
    if (!isOfficeDocumentType(type)) return null;
    const application = await exporter.missingApplication(type);
    return application === null
      ? null
      : `Microsoft ${application} isn't installed, and it's needed to export the file to PDF`;
  };

  // Converts the Document to text, and a Word or PowerPoint one to PDF too, then caches both.
  const convert = async ({ document, bytes, charset }: PlannedDocument): Promise<CachedConversion> => {
    const { name, type, sha256 } = document;
    let text: string;
    try {
      text = await convertToText(name, type, bytes, charset);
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
      for (const plan of planDocuments(dropped)) {
        const { sha256, type } = plan.document;
        planned.push({ ...plan, conversion: isConverted(type) ? await cache.read(sha256, type) : null });
      }
      // A file Office can't export rejects the whole batch, before anything is converted.
      for (const { document, conversion } of planned) {
        if (conversion !== null || !isConverted(document.type)) continue;
        const problem = await missingOfficeProblem(document.type);
        if (problem !== null) throw new DocumentError(`${document.name} can't be used: ${problem}.`);
      }
      const prepared: PreparedDocument[] = [];
      for (const plan of planned) {
        const { document, conversion: cached } = plan;
        const conversion = isConverted(document.type) ? (cached ?? (await convert(plan))) : null;
        prepared.push({ ...plan, document: withConvertedPaths(document, conversion), conversion });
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
function planDocuments(dropped: DroppedDocument[]): PlannedDocument[] {
  if (dropped.length === 0) throw new DocumentError("Add at least one document.");
  const usedNames = new Set<string>();
  const nameByHash = new Map<string, string>();
  return dropped.map(({ fileName, bytes, charset, address }) => {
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
    const document: SessionDocument = {
      name,
      type,
      path: `docs/${name}`,
      sha256,
      ...(address === undefined ? {} : { address }),
    };
    return charset === undefined ? { document, bytes } : { document, bytes, charset };
  });
}

// The base name only, without characters Windows forbids, trailing dots or spaces, or a reserved device name.
export function safeDocumentName(fileName: string): string {
  const name = (fileName.split(/[\\/]/).pop() ?? "")
    // eslint-disable-next-line no-control-regex -- control characters are exactly what must go
    .replace(/[\u0000-\u001f<>:"|?*]/g, "_")
    .replace(/[ .]+$/, "");
  if (name === "") return "_";
  return isWindowsReservedName(name) ? `_${name}` : name;
}

// `name (2).ext`, `name (3).ext`… when the name is already used (case-insensitively, as Windows compares).
// `usedNames` holds the names in lower case. `withExtension: false` takes the whole name as the stem (a name with no
// extension that may hold a dot).
export function unusedName(name: string, usedNames: ReadonlySet<string>, withExtension = true): string {
  const dot = withExtension ? name.lastIndexOf(".") : -1;
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let copy = 1; ; copy++) {
    const candidate = copy === 1 ? name : `${stem} (${copy})${extension}`;
    if (!usedNames.has(candidate.toLowerCase())) return candidate;
  }
}
