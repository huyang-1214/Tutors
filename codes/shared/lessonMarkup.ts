// The safe renderer every piece of Claude text goes through. It escapes everything first, then allows only a tiny
// markup set: inline maths `$…$` (KaTeX, no links or HTML commands), `**bold**`, `*italic*`, and a tooltip on the
// first use of each Session glossary term.
import katex from "katex";
import type { GlossaryTerm } from "./schemas";

// Rendered pieces are parked behind these private-use markers so later passes can't touch their HTML.
const open = "";
const close = "";

export function renderMarkup(text: string, glossary: readonly GlossaryTerm[] = []): string {
  const parked: string[] = [];
  const park = (html: string): string => `${open}${parked.push(html) - 1}${close}`;

  let html = escapeHtml(text.replaceAll(open, "").replaceAll(close, ""));
  // A `$` opens maths only when not followed by a space, and closes it only when not preceded by one,
  // so "$5 and $10" stays text.
  html = html.replace(/\$(?=\S)([^$]+?)(?<=\S)\$/g, (_match, tex: string) =>
    park(katex.renderToString(unescapeHtml(tex), { throwOnError: false, trust: false })),
  );
  html = html
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, "<em>$1</em>");
  html = markGlossaryTerms(html, glossary, park);
  return html.replace(new RegExp(`${open}(\\d+)${close}`, "g"), (_match, index: string) => parked[Number(index)] ?? "");
}

// Longest terms first, so "water cycle" wins over "water". Only text between tags is searched, and a term never
// starts inside an escaped character such as `&amp;`.
function markGlossaryTerms(html: string, glossary: readonly GlossaryTerm[], park: (html: string) => string): string {
  const terms = [...glossary].sort((a, b) => b.term.length - a.term.length);
  for (const { term, definition } of terms) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_&#${open}])${escapeRegExp(escapeHtml(term))}(?![\\p{L}\\p{N}_])`,
      "iu",
    );
    let marked = false;
    html = html
      .split(/(<[^>]*>)/)
      .map((part) => {
        if (marked || part.startsWith("<")) return part;
        return part.replace(pattern, (shown) => {
          marked = true;
          return park(
            `<abbr class="glossary-term" tabindex="0">${shown}` +
              `<span class="glossary-tip" role="tooltip">${renderMarkup(definition)}</span></abbr>`,
          );
        });
      })
      .join("");
  }
  return html;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function unescapeHtml(html: string): string {
  return html
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
