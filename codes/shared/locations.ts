// How a source location is shown: the file, then where in it, in one Language's words. The app's label is
// `strings.labels.locationLabel` (`water, p.3`); the Summary file has its own (`water.pdf, page 3`).
import type { SourceLocation } from "./schemas";

export type LocationWords = {
  file: (file: string) => string;
  page: (page: number) => string;
  slide: (slide: number) => string;
  sheet: (sheet: string) => string;
  heading: (heading: string) => string;
  separator: string;
};

export function locationLabelIn(words: LocationWords): (location: SourceLocation) => string {
  return ({ file, page, slide, sheet, heading }) => {
    const parts = [words.file(file)];
    if (page !== undefined) parts.push(words.page(page));
    if (slide !== undefined) parts.push(words.slide(slide));
    if (sheet !== undefined) parts.push(words.sheet(sheet));
    if (heading !== undefined) parts.push(words.heading(heading));
    return parts.join(words.separator);
  };
}

// A file's name without its extension: `water` for `water.pdf`.
export function fileStem(file: string): string {
  const dot = file.lastIndexOf(".");
  return dot > 0 ? file.slice(0, dot) : file;
}
