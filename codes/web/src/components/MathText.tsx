import { useMemo, type ReactElement } from "react";
import { renderMarkup } from "../../../shared/lessonMarkup";
import type { GlossaryTerm } from "../../../shared/schemas";

// Every piece of Claude text renders through this: the shared safe renderer, which escapes everything first.
export function MathText({ text, glossary }: { text: string; glossary?: readonly GlossaryTerm[] }): ReactElement {
  const html = useMemo(() => renderMarkup(text, glossary), [text, glossary]);
  return <span className="math-text" dangerouslySetInnerHTML={{ __html: html }} />;
}
