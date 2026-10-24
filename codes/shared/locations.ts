// How a source location is shown: `water, p.3`, `deck, slide 4`, `budget, sheet Totals`, `guide, § Setup`.
import type { SourceLocation } from "./schemas";

export function locationLabel({ file, page, slide, sheet, heading }: SourceLocation): string {
  const dot = file.lastIndexOf(".");
  const parts = [dot > 0 ? file.slice(0, dot) : file];
  if (page !== undefined) parts.push(`p.${page}`);
  if (slide !== undefined) parts.push(`slide ${slide}`);
  if (sheet !== undefined) parts.push(`sheet ${sheet}`);
  if (heading !== undefined) parts.push(`§ ${heading}`);
  return parts.join(", ");
}
