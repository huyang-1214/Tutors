// How a source location is shown: `water, p.3`, `deck, slide 4`, `budget, sheet Totals`, `guide, § Setup`.
import type { SourceLocation } from "./schemas";

// The words a location is shown with in one Language. The Language's own label is `strings.labels.locationLabel`.
export type LocationWords = {
  page: (page: number) => string;
  slide: (slide: number) => string;
  sheet: (sheet: string) => string;
  heading: (heading: string) => string;
  separator: string;
};

export function locationLabelIn(words: LocationWords): (location: SourceLocation) => string {
  return ({ file, page, slide, sheet, heading }) => {
    const dot = file.lastIndexOf(".");
    const parts = [dot > 0 ? file.slice(0, dot) : file];
    if (page !== undefined) parts.push(words.page(page));
    if (slide !== undefined) parts.push(words.slide(slide));
    if (sheet !== undefined) parts.push(words.sheet(sheet));
    if (heading !== undefined) parts.push(words.heading(heading));
    return parts.join(words.separator);
  };
}

// In English.
export const locationLabel = locationLabelIn({
  page: (page) => `p.${page}`,
  slide: (slide) => `slide ${slide}`,
  sheet: (sheet) => `sheet ${sheet}`,
  heading: (heading) => `§ ${heading}`,
  separator: ", ",
});
