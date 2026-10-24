// The Document types a Session accepts, recognised by file extension.
import type { DocumentType } from "./schemas";

const extensions: Record<DocumentType, string[]> = {
  pdf: [".pdf"],
  txt: [".txt"],
  md: [".md"],
};

// In the order the drop box lists them.
export const documentTypes = Object.keys(extensions) as DocumentType[];

export const acceptedExtensions: string[] = Object.values(extensions).flat();

const labels = documentTypes.map((type) => type.toUpperCase());

// "PDF, TXT, MD", as the drop box lists them.
export const documentTypeList = labels.join(", ");

export const unsupportedTypeProblem = `only ${labels.slice(0, -1).join(", ")} and ${labels.at(-1)} files are supported`;

export function documentTypeOf(fileName: string): DocumentType | null {
  const lower = fileName.toLowerCase();
  return documentTypes.find((type) => extensions[type].some((extension) => lower.endsWith(extension))) ?? null;
}
