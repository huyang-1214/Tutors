// Ingest: checks dropped files against the conversion cache and ingests a batch into a Session folder. One
// unsupported, empty or duplicate file rejects the whole batch before anything is written.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { documentTypeOf, isConverted, unsupportedTypeProblem } from "../../shared/fileTypes";
import type { DocumentCheck, SessionDocument } from "../../shared/schemas";
import { isWindowsReservedName } from "../../shared/sessionName";
import { DocumentError } from "../errors";
import { createConversionCache } from "./conversionCache";
import { convertToText } from "./converters";
import type { OfficePdfExporter } from "./officePdfExporter";

export type DroppedDocument = { fileName: string; bytes: Uint8Array };

// A checked and converted batch, not yet in any Session folder.
export type IngestedBatch = {
  documents: SessionDocument[];
  // Writes the Document copies and their extracted text into the Session folder.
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

type PreparedDocument = { document: SessionDocument; bytes: Uint8Array; text: string | null };

export function createIngest({ cacheDir, converterVersion: version = converterVersion }: IngestOptions): Ingest {
  const cache = createConversionCache(cacheDir, version);

  // The cached text, or a fresh conversion, which is then cached.
  const textOf = async (document: SessionDocument, bytes: Uint8Array): Promise<string> => {
    const cached = await cache.read(document.sha256, document.type);
    if (cached !== null) return cached;
    let text: string;
    try {
      text = await convertToText(document.name, document.type, bytes);
    } catch (error) {
      // A damaged or mislabelled file, such as a renamed ZIP: the batch is rejected like any unusable file.
      throw new DocumentError(`${document.name} couldn't be converted to text.`, { cause: error });
    }
    await cache.store(document.sha256, document.type, text);
    return text;
  };

  return {
    async check(files) {
      return Promise.all(
        files.map(async ({ name, sha256 }): Promise<DocumentCheck> => {
          const type = documentTypeOf(name);
          if (type === null) return { name, conversion: "none", problem: unsupportedTypeProblem };
          if (!isConverted(type)) return { name, conversion: "none" };
          return { name, conversion: (await cache.read(sha256, type)) === null ? "needed" : "cached" };
        }),
      );
    },

    async prepare(dropped) {
      const planned = planDocuments(dropped);
      const prepared: PreparedDocument[] = [];
      for (const { document, bytes } of planned) {
        const text = isConverted(document.type) ? await textOf(document, bytes) : null;
        prepared.push({
          document: text === null ? document : { ...document, extractedPath: `docs/extracted/${document.name}.md` },
          bytes,
          text,
        });
      }
      return {
        documents: prepared.map(({ document }) => document),
        async writeInto(sessionFolder) {
          await mkdir(join(sessionFolder, "docs"), { recursive: true });
          for (const { document, bytes, text } of prepared) {
            await writeFile(join(sessionFolder, document.path), bytes);
            if (text === null || document.extractedPath === undefined) continue;
            await mkdir(join(sessionFolder, "docs", "extracted"), { recursive: true });
            await writeFile(join(sessionFolder, document.extractedPath), text);
          }
        },
      };
    },
  };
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
