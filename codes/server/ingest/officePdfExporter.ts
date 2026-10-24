// The OfficePdfExporter seam: Word and PowerPoint Documents are also exported to PDF through the installed Office.
// The real adapter drives PowerShell (ticket 13); the fake writes a stub PDF and counts calls.
import { writeFile } from "node:fs/promises";

export type OfficeDocumentType = "docx" | "pptx";

export interface OfficePdfExporter {
  // The Office application that is missing for this type ("Word", "PowerPoint"), or null when it's installed.
  missingApplication(type: OfficeDocumentType): Promise<string | null>;
  exportPdf(inputPath: string, outputPath: string, type: OfficeDocumentType): Promise<void>;
}

export type FakeOfficePdfExporter = OfficePdfExporter & {
  exports: { inputPath: string; outputPath: string; type: OfficeDocumentType }[];
  missing: Set<OfficeDocumentType>;
};

const applicationNames: Record<OfficeDocumentType, string> = { docx: "Word", pptx: "PowerPoint" };

export function createFakeOfficePdfExporter(): FakeOfficePdfExporter {
  const exports: FakeOfficePdfExporter["exports"] = [];
  const missing = new Set<OfficeDocumentType>();
  return {
    exports,
    missing,
    async missingApplication(type) {
      return missing.has(type) ? applicationNames[type] : null;
    },
    async exportPdf(inputPath, outputPath, type) {
      exports.push({ inputPath, outputPath, type });
      await writeFile(outputPath, "%PDF-1.4\n% fake Office export\n%%EOF\n");
    },
  };
}
