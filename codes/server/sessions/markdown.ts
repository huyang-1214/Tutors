// The Markdown files the store renders into a Session folder from its records.
import type { GlossaryTerm, SourceLocation } from "../../shared/schemas";

// `GLOSSARY.md`: the Session glossary as Claude's /wait-what reads it, so "simpler" uses the learner's vocabulary.
export function renderGlossaryFile(glossary: readonly GlossaryTerm[]): string {
  const terms = glossary.map(({ term, definition, source }) =>
    [`**${term}**:`, definition, ...(source === undefined ? [] : [`_Source_: ${locationText(source)}`])].join("\n"),
  );
  return `# Session glossary\n\n${terms.length === 0 ? "No terms yet." : terms.join("\n\n")}\n`;
}

function locationText({ file, page, slide, sheet, heading }: SourceLocation): string {
  const parts = [file];
  if (page !== undefined) parts.push(`page ${page}`);
  if (slide !== undefined) parts.push(`slide ${slide}`);
  if (sheet !== undefined) parts.push(`sheet ${sheet}`);
  if (heading !== undefined) parts.push(heading);
  return parts.join(", ");
}
