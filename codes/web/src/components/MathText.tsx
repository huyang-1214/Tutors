import { useMemo, type ReactElement } from "react";
import { renderMarkup } from "../../../shared/lessonMarkup";
import type { GlossaryTerm } from "../../../shared/schemas";

// Every piece of Claude text renders through this: the shared safe renderer, which escapes everything first.
// `isBlock` text (a Lesson's) may hold paragraphs, lists and display maths, so it renders in a block of its own.
export function MathText({
  text,
  glossary,
  isBlock = false,
}: {
  text: string;
  glossary?: readonly GlossaryTerm[];
  isBlock?: boolean;
}): ReactElement {
  const html = useMemo(() => renderMarkup(text, glossary, { block: isBlock }), [text, glossary, isBlock]);
  return isBlock ? (
    <div className="math-text" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span className="math-text" dangerouslySetInnerHTML={{ __html: html }} />
  );
}
