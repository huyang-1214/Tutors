// Where the source viewer highlights a cited location in a Document's extracted text.
import type { SourceLocation } from "../../shared/schemas";

// The first found of: the quote, the sheet's section, the slide's section, the heading. Case and runs of whitespace
// are ignored, since a quote rarely keeps the text's line breaks.
export function findPassage(
  text: string,
  { sheet, slide, heading }: SourceLocation,
  quote: string | undefined,
): { start: number; end: number } | null {
  const patterns = [
    quote === undefined ? null : loosePattern(quote),
    sheet === undefined ? null : loosePattern(`## Sheet: ${sheet}`),
    // Slide 1 isn't the start of Slide 10.
    slide === undefined ? null : new RegExp(`## Slide ${slide}(?!\\d)`, "i"),
    heading === undefined ? null : loosePattern(heading),
  ];
  for (const pattern of patterns) {
    const match = pattern?.exec(text);
    if (match !== null && match !== undefined) return { start: match.index, end: match.index + match[0].length };
  }
  return null;
}

// Whitespace in the needle matches any whitespace. Chinese has no spaces between words, so between two Han characters
// whitespace is optional: the extraction may break a line inside a Chinese quote, and a quote may space it out.
function loosePattern(needle: string): RegExp | null {
  const words = needle
    .trim()
    .replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return null;
  const pattern = words
    .map((word) =>
      word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/(?<=\p{Script=Han})(?=\p{Script=Han})/gu, "\\s*"),
    )
    .join("\\s+");
  return new RegExp(pattern, "iu");
}
