// The safe renderer every piece of Claude text goes through. It escapes everything first, then allows only a tiny
// markup set: inline maths `$…$` (KaTeX, no links or HTML commands), `**bold**`, `*italic*`, and a tooltip on the
// first use of each Session glossary term. Block text (a Lesson's) also has paragraphs (blank lines), `- ` lists and
// display maths `$$…$$`.
import katex from "katex";
import type { GlossaryTerm } from "./schemas";

// Rendered pieces are parked behind these private-use markers so later passes can't touch their HTML.
const open = "";
const close = "";

const parkedPiece = new RegExp(`${open}(\\d+)${close}`, "g");

// A `$` opens maths only when not followed by a space, and closes it only when not preceded by one, so "$5 and $10"
// stays text.
const inlineMaths = /\$(?=\S)([^$]+?)(?<=\S)\$/g;
const bold = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g;
const italic = /\*(?=\S)(.+?)(?<=\S)\*/g;

export type MarkupOptions = {
  // Block text: paragraphs, lists and display maths, as a Lesson's text has.
  block?: boolean;
  // Maths as KaTeX's HTML (styled by its CSS and fonts, in the app), or as MathML alone, which a browser shows with
  // nothing else loaded (saved pages, opened offline).
  maths?: "html" | "mathml";
};

export function renderMarkup(
  text: string,
  glossary: readonly GlossaryTerm[] = [],
  { block = false, maths: mathsOutput = "html" }: MarkupOptions = {},
): string {
  const parked: string[] = [];
  const park = (html: string): string => `${open}${parked.push(html) - 1}${close}`;
  const output = mathsOutput === "mathml" ? "mathml" : "htmlAndMathml";
  const maths = (tex: string, displayMode: boolean): string =>
    park(katex.renderToString(unescapeHtml(tex), { displayMode, output, throwOnError: false, trust: false }));

  let html = escapeHtml(text.replaceAll(open, "").replaceAll(close, ""));
  // Display maths first, so its `$$` never reads as two inline `$`. It may run over several lines.
  if (block) html = html.replace(/\$\$([\s\S]+?)\$\$/g, (_match, tex: string) => maths(tex.trim(), true));
  html = html.replace(inlineMaths, (_match, tex: string) => maths(tex, false));
  html = html.replace(bold, "<strong>$1</strong>").replace(italic, "<em>$1</em>");
  if (block) html = blocks(html);
  html = markGlossaryTerms(html, glossary, park, (definition) => renderMarkup(definition, [], { maths: mathsOutput }));
  return html.replace(parkedPiece, (_match, index: string) => parked[Number(index)] ?? "");
}

// Inline text as words alone, for where no markup can go (an image's accessible label): maths as its source without
// the `$` signs, emphasis without its marks. A glossary term is a plain word in the text already. Not escaped.
export function plainText(text: string): string {
  const maths: string[] = [];
  return text
    .replaceAll(open, "")
    .replaceAll(close, "")
    .replace(inlineMaths, (_match, tex: string) => `${open}${maths.push(tex) - 1}${close}`)
    .replace(bold, "$1")
    .replace(italic, "$1")
    .replace(parkedPiece, (_match, index: string) => maths[Number(index)] ?? "");
}

// Paragraphs are split by blank lines. Within one, consecutive lines starting "- " make a list and the other lines a
// paragraph, their line breaks read as spaces.
function blocks(html: string): string {
  return html
    .split(/\n[ \t]*\n/)
    .flatMap((chunk) => {
      const runs: { item: boolean; lines: string[] }[] = [];
      for (const line of chunk.split("\n")) {
        if (line.trim() === "") continue;
        const item = /^\s*- /.test(line);
        const last = runs.at(-1);
        if (last?.item === item) last.lines.push(line);
        else runs.push({ item, lines: [line] });
      }
      return runs.map(({ item, lines }) =>
        item
          ? `<ul>${lines.map((line) => `<li>${line.replace(/^\s*- /, "").trim()}</li>`).join("")}</ul>`
          : `<p>${lines.map((line) => line.trim()).join(" ")}</p>`,
      );
    })
    .join("");
}

// Longest terms first, so "water cycle" wins over "water". Only text between tags is searched, and a term never
// starts inside an escaped character such as `&amp;`. `define` renders a term's definition for its tooltip.
function markGlossaryTerms(
  html: string,
  glossary: readonly GlossaryTerm[],
  park: (html: string) => string,
  define: (definition: string) => string,
): string {
  const terms = [...glossary].sort((a, b) => b.term.length - a.term.length);
  for (const { term, definition } of terms) {
    const pattern = termPattern(escapeRegExp(escapeHtml(term)), /\p{Script=Han}/u.test(term));
    let marked = false;
    html = html
      .split(/(<[^>]*>)/)
      .map((part) => {
        if (marked || part.startsWith("<")) return part;
        return part.replace(pattern, (shown) => {
          marked = true;
          return park(
            `<abbr class="glossary-term" tabindex="0">${shown}` +
              `<span class="glossary-tip" role="tooltip">${define(definition)}</span></abbr>`,
          );
        });
      })
      .join("");
  }
  return html;
}

// A term with Han characters in it matches anywhere, since Chinese has no spaces between words. Any other term matches
// only as whole words: no letter, digit or `_` just before or after it, Han characters aside, so "DNA" is found in
// "里的DNA很" but "cycle" isn't in "bicycle".
function termPattern(term: string, han: boolean): RegExp {
  if (han) return new RegExp(`(?<![&#${open}])${term}`, "iv");
  const wordCharacter = String.raw`[[\p{L}\p{N}_]--\p{Script=Han}]`;
  return new RegExp(`(?<![&#${open}]|${wordCharacter})${term}(?!${wordCharacter})`, "iv");
}

// Plain text made safe to put in HTML, in an element or an attribute.
export function escapeHtml(text: string): string {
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
