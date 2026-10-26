// The translate step's checks (ADR 0005): a Translation must have the original's structure, keep every quote from the
// Documents word for word, keep every maths expression as it was, and keep every number of a Visual. Each takes the
// JSON sent to Claude and the JSON it returned, and gives the first problem, or null. Fields that name a part
// (`identityKeys`) must come back as they were.
import { identityKeys, isRecord, type Json } from "../../shared/jsonWalk";
import { numbersIn } from "../../shared/visualChecks";
import { countWords } from "../../shared/words";

// Opening and closing quotation marks: straight, curly and Chinese corner brackets.
const quotation = /"([^"\n]+)"|“([^”\n]+)”|「([^」\n]+)」|『([^』\n]+)』/g;

// A quoted passage this long is taken for a quote from the Documents; a shorter one ("The right answer", “复利”) is
// a term or a phrase, translated with the rest. A Han character counts as a word (`countWords`).
const quoteWords = 4;

// As the safe renderer reads maths: display `$$…$$` first, then inline `$…$` whose `$`s don't touch a space, so
// "$5 and $10" stays text.
const displayMaths = /\$\$[\s\S]+?\$\$/g;
const inlineMaths = /\$(?=\S)[^$]+?(?<=\S)\$/g;

// The translation has every field and item the original has, and no other, in the same order; ids, numbers and
// other fixed values (a Quiz's correct indexes) unchanged; and text wherever the original has text.
export function structureProblem(original: Json, translated: Json, path = ""): string | null {
  const where = path === "" ? "the reply" : path;
  if (translated === undefined) return `${where} is missing.`;
  if (typeof original === "string") return typeof translated === "string" ? null : `${where} must be text.`;
  if (Array.isArray(original)) {
    if (!Array.isArray(translated)) return `${where} must be a list.`;
    if (translated.length !== original.length) {
      return `${where} has ${translated.length} item${translated.length === 1 ? "" : "s"}; the original has ${original.length}.`;
    }
    for (const [index, item] of original.entries()) {
      const problem = structureProblem(item, translated[index], `${path}[${index}]`);
      if (problem !== null) return problem;
    }
    return null;
  }
  if (isRecord(original)) {
    if (!isRecord(translated)) return `${where} must be an object.`;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) continue;
      const inner = path === "" ? key : `${path}.${key}`;
      const problem = identityKeys.includes(key)
        ? fixedProblem(value, translated[key], inner)
        : structureProblem(value, translated[key], inner);
      if (problem !== null) return problem;
    }
    const extra = Object.keys(translated).find((key) => translated[key] !== undefined && original[key] === undefined);
    return extra === undefined
      ? null
      : `${path === "" ? extra : `${path}.${extra}`} isn't in the original: leave it out.`;
  }
  return fixedProblem(original, translated, where);
}

function fixedProblem(original: Json, translated: Json, path: string): string | null {
  if (translated === original) return null;
  return translated === undefined
    ? `${path} is missing.`
    : `${path} must stay ${String(original)} (got ${String(translated)}).`;
}

// The quotes from the Documents in a text: the passages in quotation marks long enough to be one.
export function quotesIn(text: string): string[] {
  return [...text.matchAll(quotation)]
    .map((match) => match.slice(1).find((group) => group !== undefined) ?? "")
    .filter((passage) => wordsOf(passage) >= quoteWords);
}

// Every quote in a piece's text, once each: what the prompt tells Claude to keep.
export function quotesOf(original: Json): string[] {
  return [...new Set(textPairs(original, original).flatMap(({ text }) => quotesIn(text)))];
}

// Each text of the translation keeps every quote of the original's, word for word; its quotation marks may change.
export function quotesProblem(original: Json, translated: Json): string | null {
  for (const { path, text, translatedText } of textPairs(original, translated)) {
    const lost = quotesIn(text).find((quote) => !translatedText.includes(quote));
    if (lost !== undefined) return `${path} must keep the quote “${lost}” exactly as it is.`;
  }
  return null;
}

// The maths expressions in a text, with their `$`s.
export function mathsIn(text: string): string[] {
  const display = text.match(displayMaths) ?? [];
  const inline = text.replace(displayMaths, " ").match(inlineMaths) ?? [];
  return [...display, ...inline];
}

// Each text of the translation has the original's maths expressions exactly, in any order, and no other.
export function mathsProblem(original: Json, translated: Json): string | null {
  for (const { path, text, translatedText } of textPairs(original, translated)) {
    const left = mathsIn(translatedText);
    for (const expression of mathsIn(text)) {
      const index = left.indexOf(expression);
      if (index === -1) return `${path} must keep the maths ${expression} exactly as it is.`;
      left.splice(index, 1);
    }
    if (left.length > 0) return `${path} has maths the original hasn't: ${left.join(", ")}.`;
  }
  return null;
}

// Each text of a Visual in the translation has the original's numbers, in any order, and no other (ADR 0007): a
// translation changes a Visual's words, never its data. Digits are compared (`numbersIn`), so "£1,628.89" may become
// "1628.89 英镑"; a number written out in words is a number dropped. The numbers in a Lesson's own text are left to
// the translation.
export function visualNumbersProblem(original: Json, translated: Json): string | null {
  for (const visual of visualPairs(original, translated)) {
    for (const { path, text, translatedText } of textPairs(visual.original, visual.translated, visual.path)) {
      const left = numbersIn(translatedText);
      for (const number of numbersIn(text)) {
        const index = left.indexOf(number);
        if (index === -1) return `${path} must keep the number ${number} exactly as it is.`;
        left.splice(index, 1);
      }
      if (left.length > 0) return `${path} has a number the original hasn't: ${left.join(", ")}.`;
    }
  }
  return null;
}

// Each Visual's text in the original (a `visual` field, wherever it is) with the translation's at the same place.
function visualPairs(
  original: Json,
  translated: Json,
  path = "",
): { path: string; original: Json; translated: Json }[] {
  if (Array.isArray(original)) {
    if (!Array.isArray(translated)) return [];
    return original.flatMap((item: Json, index) => visualPairs(item, translated[index], `${path}[${index}]`));
  }
  if (isRecord(original) && isRecord(translated)) {
    return Object.entries(original).flatMap(([key, value]) => {
      const inner = path === "" ? key : `${path}.${key}`;
      return key === "visual"
        ? [{ path: inner, original: value, translated: translated[key] }]
        : visualPairs(value, translated[key], inner);
    });
  }
  return [];
}

// Each text of the original with the translation's at the same place, ids left out.
function textPairs(
  original: Json,
  translated: Json,
  path = "",
): { path: string; text: string; translatedText: string }[] {
  if (typeof original === "string") {
    return typeof translated === "string" ? [{ path, text: original, translatedText: translated }] : [];
  }
  if (Array.isArray(original)) {
    if (!Array.isArray(translated)) return [];
    return original.flatMap((item: Json, index) => textPairs(item, translated[index], `${path}[${index}]`));
  }
  if (isRecord(original) && isRecord(translated)) {
    return Object.entries(original).flatMap(([key, value]) =>
      identityKeys.includes(key) ? [] : textPairs(value, translated[key], path === "" ? key : `${path}.${key}`),
    );
  }
  return [];
}

// Punctuation is no word.
function wordsOf(passage: string): number {
  return countWords(passage.replace(/\p{P}+/gu, " "));
}
