// The Document types a Session accepts, recognised by file extension.
import type { DocumentType } from "./schemas";

const extensions: Record<DocumentType, string[]> = {
  pdf: [".pdf"],
  docx: [".docx"],
  pptx: [".pptx"],
  xlsx: [".xlsx"],
  csv: [".csv"],
  html: [".html", ".htm"],
  txt: [".txt"],
  md: [".md"],
};

// In the order the drop box lists them.
export const documentTypes = Object.keys(extensions) as DocumentType[];

export const acceptedExtensions: string[] = Object.values(extensions).flat();

const labels = documentTypes.map((type) => type.toUpperCase());

// "PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT, MD", as the drop box lists them.
export const documentTypeList = labels.join(", ");

export const unsupportedTypeProblem = `only ${labels.slice(0, -1).join(", ")} and ${labels.at(-1)} files are supported`;

export function documentTypeOf(fileName: string): DocumentType | null {
  const lower = fileName.toLowerCase();
  return documentTypes.find((type) => extensions[type].some((extension) => lower.endsWith(extension))) ?? null;
}

// PDF, TXT and MD are read as they are; every other type is converted to text first.
export function isConverted(type: DocumentType): boolean {
  return type !== "pdf" && type !== "txt" && type !== "md";
}
