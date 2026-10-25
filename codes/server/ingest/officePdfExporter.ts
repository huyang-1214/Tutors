// The OfficePdfExporter seam: Word and PowerPoint Documents are also exported to PDF through the installed Office.
// The real adapter runs `scripts/export-pdf.ps1` in PowerShell; the fake writes a stub PDF and counts calls.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { DocumentType } from "../../shared/schemas";

export type OfficeDocumentType = "docx" | "pptx";

export interface OfficePdfExporter {
  // The Office application that is missing for this type ("Word", "PowerPoint"), or null when it's installed.
  missingApplication(type: OfficeDocumentType): Promise<string | null>;
  exportPdf(inputPath: string, outputPath: string, type: OfficeDocumentType): Promise<void>;
}

const applicationNames: Record<OfficeDocumentType, string> = { docx: "Word", pptx: "PowerPoint" };

// Word and PowerPoint Documents are the ones exported to PDF.
export function isOfficeDocumentType(type: DocumentType): type is OfficeDocumentType {
  return type === "docx" || type === "pptx";
}

// Office export can take a while on a long deck; past this the export counts as failed.
const exportTimeoutMs = 180_000;

// Runs `export-pdf.ps1` in a hidden Windows PowerShell. Whether an application is installed is asked once per type.
export function createPowerShellOfficePdfExporter(scriptPath: string): OfficePdfExporter {
  const availability = new Map<OfficeDocumentType, Promise<boolean>>();

  const runScript = (args: string[]): Promise<string> =>
    new Promise((resolveRun, reject) => {
      execFile(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath, ...args],
        { windowsHide: true, timeout: exportTimeoutMs },
        (error, stdout, stderr) => {
          if (error === null) resolveRun(stdout);
          else reject(new Error(`export-pdf.ps1 failed: ${stderr.trim() || error.message}`, { cause: error }));
        },
      );
    });

  // True when the script finds the application's COM class; a script that can't run counts as missing.
  const isAvailable = (type: OfficeDocumentType): Promise<boolean> => {
    let known = availability.get(type);
    if (known === undefined) {
      known = runScript(["-CheckKind", type]).then(
        (output) => output.trim() === "available",
        () => false,
      );
      availability.set(type, known);
    }
    return known;
  };

  return {
    async missingApplication(type) {
      return (await isAvailable(type)) ? null : applicationNames[type];
    },
    async exportPdf(inputPath, outputPath, type) {
      // Office resolves a relative path against its own folder, so both are made absolute.
      await runScript(["-Kind", type, "-InputPath", resolve(inputPath), "-OutputPath", resolve(outputPath)]);
    },
  };
}

export type FakeOfficePdfExporter = OfficePdfExporter & {
  exports: { inputPath: string; outputPath: string; type: OfficeDocumentType; inputSha256: string }[];
  missing: Set<OfficeDocumentType>;
};

export function createFakeOfficePdfExporter(): FakeOfficePdfExporter {
  const exports: FakeOfficePdfExporter["exports"] = [];
  const missing = new Set<OfficeDocumentType>();
  return {
    exports,
    missing,
    async missingApplication(type) {
      return missing.has(type) ? applicationNames[type] : null;
    },
    // Records the input's content hash, read at export time as Office would read it.
    async exportPdf(inputPath, outputPath, type) {
      const inputSha256 = createHash("sha256")
        .update(await readFile(inputPath))
        .digest("hex");
      exports.push({ inputPath, outputPath, type, inputSha256 });
      await writeFile(outputPath, "%PDF-1.4\n% fake Office export\n%%EOF\n");
    },
  };
}
