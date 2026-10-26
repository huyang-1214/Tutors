// The Document types a Session accepts, recognised by file extension, and how each is read: the one map every module
// asks, so a new type is added in one place.
import type { DocumentType } from "./schemas";

type DocumentTypeInfo = {
  extensions: string[];
  // A copy read as it is, as a PDF or as plain text; any other type is converted to text first.
  readAsItIs?: "pdf" | "text";
  // The Office application that also exports it to PDF.
  officeApplication?: string;
};

const documentTypeInfo = {
  pdf: { extensions: [".pdf"], readAsItIs: "pdf" },
  docx: { extensions: [".docx"], officeApplication: "Word" },
  pptx: { extensions: [".pptx"], officeApplication: "PowerPoint" },
  xlsx: { extensions: [".xlsx"] },
  csv: { extensions: [".csv"] },
  html: { extensions: [".html", ".htm"] },
  txt: { extensions: [".txt"], readAsItIs: "text" },
  md: { extensions: [".md"], readAsItIs: "text" },
} as const satisfies Record<DocumentType, DocumentTypeInfo>;

type InfoOf = typeof documentTypeInfo;

// Word and PowerPoint: the types exported to PDF through the installed Office.
export type OfficeDocumentType = {
  [T in DocumentType]: InfoOf[T] extends { officeApplication: string } ? T : never;
}[DocumentType];

// In the order the drop box lists them.
export const documentTypes = Object.keys(documentTypeInfo) as DocumentType[];

export const acceptedExtensions: string[] = documentTypes.flatMap((type) => documentTypeInfo[type].extensions);

// "PDF", "DOCX"…, in the same order.
export const documentTypeLabels: string[] = documentTypes.map((type) => type.toUpperCase());

// "PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT, MD", as the drop box lists them.
export const documentTypeList = documentTypeLabels.join(", ");

// The server's own (English) reason a file is refused; the form shows `home.form.unsupported` in the Language.
export const unsupportedTypeProblem = `only ${documentTypeLabels.slice(0, -1).join(", ")} and ${documentTypeLabels.at(-1)} files are supported`;

export function documentTypeOf(fileName: string): DocumentType | null {
  const lower = fileName.toLowerCase();
  return (
    documentTypes.find((type) =>
      documentTypeInfo[type].extensions.some((extension: string) => lower.endsWith(extension)),
    ) ?? null
  );
}

// The extension a file of this type is named with: ".html" for HTML, ".pdf" for PDF…
export function extensionOf(type: DocumentType): string {
  return documentTypeInfo[type].extensions[0];
}

// How the copy itself is read: PDF as a PDF, TXT and MD as plain text, or null for a type converted to text first.
export function readAsItIs(type: DocumentType): "pdf" | "text" | null {
  const info: DocumentTypeInfo = documentTypeInfo[type];
  return info.readAsItIs ?? null;
}

// Every type not read as it is is converted to text first.
export function isConverted(type: DocumentType): boolean {
  return readAsItIs(type) === null;
}

export function isOfficeDocumentType(type: DocumentType): type is OfficeDocumentType {
  return officeApplicationOf(type) !== null;
}

// The Office application that exports this type to PDF ("Word", "PowerPoint"), or null when none does.
export function officeApplicationOf(type: DocumentType): string | null {
  const info: DocumentTypeInfo = documentTypeInfo[type];
  return info.officeApplication ?? null;
}
