// The Visual checks (ADR 0007), pure: the Visual schema (a Lesson reply takes any value as a Visual, so a broken one
// fails only itself), what zod can't state of a Visual (each table row as long as the columns, each series as long as
// the x values), its word limits, and the numbers rule: every number must be in the text of a Document the Visual
// cites, unless it says how its numbers were worked out (`workedOutFrom`) or none of the Documents it cites has text (a
// scanned PDF). A Lesson reply breaking them gets one fix request; the Visuals still breaking them are then dropped and
// the Lesson kept.
import type { z } from "zod";
import { visualSchema, type Visual } from "./schemas";
import { countLabelWords, hasHan } from "./words";

// Every Document of the Session by its name there (a location's `file`), with its text: "" for one with none (a
// scanned PDF, a missing copy). A Visual may cite only these.
export type DocumentTexts = ReadonlyMap<string, string>;

// A Lesson section or the Example, which may hold a Visual after its text: as a reply has it, not yet held to the
// Visual schema, or as a Lesson keeps it.
type PartWithVisual = { text: string; visual?: unknown };
// A Lesson reply, or a Lesson's content: its sections and its Example.
export type LessonWithVisuals = { sections: readonly PartWithVisual[]; example: PartWithVisual };

// The Lesson with each Visual it keeps held to the Visual schema.
type Checked<P extends PartWithVisual> = Omit<P, "visual"> & { visual?: Visual };
export type WithCheckedVisuals<L extends LessonWithVisuals> = Omit<L, "sections" | "example"> & {
  sections: Checked<L["sections"][number]>[];
  example: Checked<L["example"]>;
};

// The most words in each label (`countLabelWords`: a Han character is half a word, so a Chinese step label may have
// 12 characters and a summary 80).
export const visualWordLimits = {
  summary: 40,
  // A table's header labels and cells.
  cell: 20,
  // A chart's axis labels, x labels and series names.
  chartLabel: 10,
  stepLabel: 6,
  stepNote: 15,
};

// A number as written: grouped in thousands by commas, or plain, with any decimals.
const number = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?|\.\d+`;
const numbers = new RegExp(`(?<!\\d)(?:${number})`, "g");
// A cell that is a number, with at most a sign before it, a currency symbol and one unit ("£1,628.89", "5%", "20 years").
const numericCell = new RegExp(`^[+\\-−±]?\\s?[£$€¥]?\\s?(?:${number})\\s?(?:%|[\\p{L}°µ/²³]+)?$`, "u");

// A sentence ends at a full stop, question or exclamation mark followed by a space (so not a decimal point), or at a
// Chinese one, closing quotes and brackets kept with it, or at a line break.
const sentenceEndBeforeMore = /[.!?]["'”’)\]]*\s+\S|[。！？]["'”’)」』）]*\s*\S|\n\s*\S/u;

// The first problem with the Visual, or null when it is fine.
export function visualProblem(visual: unknown, documentTexts: DocumentTexts): string | null {
  const checked = checkedVisual(visual, documentTexts);
  return "problem" in checked ? checked.problem : null;
}

// Every Visual's problem in a Lesson reply, each saying where it is, or null when all are fine: the soft check that
// earns one retry, which names every Visual that would otherwise be dropped.
export function lessonVisualsProblem(reply: LessonWithVisuals, documentTexts: DocumentTexts): string | null {
  const parts = [
    ...reply.sections.map((section, index) => [`section ${index + 1}'s visual`, section] as const),
    ["the example's visual", reply.example] as const,
  ];
  const problems = parts.flatMap(([where, { visual }]) => {
    const problem = visual === undefined ? null : visualProblem(visual, documentTexts);
    return problem === null ? [] : [`${where}: ${problem}`];
  });
  return problems.length === 0 ? null : problems.join(" ");
}

// The reply with every Visual that breaks a rule dropped, and the rest as it was: after the one retry.
export function withoutBadVisuals<L extends LessonWithVisuals>(
  reply: L,
  documentTexts: DocumentTexts,
): WithCheckedVisuals<L> {
  const kept = <P extends PartWithVisual>({ visual, ...rest }: P): Checked<P> => {
    if (visual === undefined) return rest;
    const checked = checkedVisual(visual, documentTexts);
    return "problem" in checked ? rest : { ...rest, visual: checked.visual };
  };
  return { ...reply, sections: reply.sections.map(kept), example: kept(reply.example) };
}

// The Visual as the Visual schema reads it, or its first problem: with the schema, then the summary, the shape and
// labels, the sources and the numbers.
function checkedVisual(visual: unknown, documentTexts: DocumentTexts): { visual: Visual } | { problem: string } {
  const parsed = visualSchema.safeParse(visual);
  if (!parsed.success) return { problem: schemaProblem(parsed.error) };
  const problem =
    summaryProblem(parsed.data.summary) ??
    kindProblem(parsed.data) ??
    sourcesProblem(parsed.data, documentTexts) ??
    numbersProblem(parsed.data, documentTexts);
  return problem === null ? { visual: parsed.data } : { problem };
}

// Every file a Visual cites is a Document of the Session: one that isn't can't be opened, nor its numbers checked.
function sourcesProblem(visual: Visual, documentTexts: DocumentTexts): string | null {
  const unknown = [...new Set(visual.sources.map(({ file }) => file).filter((file) => !documentTexts.has(file)))];
  if (unknown.length === 0) return null;
  const cite = [...documentTexts.keys()].join(", ");
  return `${unknown.join(", ")} ${unknown.length === 1 ? "isn't a document" : "aren't documents"} of this session; cite only ${cite}.`;
}

// What breaks the schema, where in the Visual, as the step caller words a reply's (`rows: Too big: …`).
function schemaProblem(error: z.ZodError): string {
  const issues = error.issues.map(({ path, message }) => `${path.length === 0 ? "it" : path.join(".")}: ${message}`);
  return `${issues.join("; ")}.`;
}

// Each number in the text, as its digits: without thousands separators, sign or trailing decimal zeros, so £1,500.00
// and 1500 read alike. Full-width digits read as digits.
export function numbersIn(text: string): string[] {
  return [...text.normalize("NFKC").matchAll(numbers)].map(([written]) => digitsOf(written));
}

// Whether a table cell is a number (with at most a sign, a currency symbol and a unit), whose number the numbers rule
// holds to the Documents. A cell of text with a number in it ("Year 7") is text.
export function isNumericCell(cell: string): boolean {
  return numericCell.test(cell.normalize("NFKC").trim());
}

function summaryProblem(summary: string): string | null {
  if (sentenceEndBeforeMore.test(summary.trim())) return "the summary must be one sentence.";
  return wordsProblem("the summary", summary, visualWordLimits.summary);
}

function kindProblem(visual: Visual): string | null {
  switch (visual.kind) {
    case "table": {
      for (const [index, header] of visual.columns.entries()) {
        const problem = wordsProblem(`column ${index + 1}'s header`, header, visualWordLimits.cell);
        if (problem !== null) return problem;
      }
      for (const [index, row] of visual.rows.entries()) {
        if (row.length !== visual.columns.length) {
          return `row ${index + 1} has ${row.length} cells; the table has ${visual.columns.length} columns.`;
        }
        for (const [cellIndex, cell] of row.entries()) {
          const problem = wordsProblem(`row ${index + 1}, cell ${cellIndex + 1}`, cell, visualWordLimits.cell);
          if (problem !== null) return problem;
        }
      }
      return null;
    }
    case "chart": {
      const labels: [string, string][] = [
        ["xLabel", visual.xLabel],
        ["yLabel", visual.yLabel],
        ...visual.xValues.flatMap((value, index): [string, string][] =>
          typeof value === "string" ? [[`x value ${index + 1}`, value]] : [],
        ),
        ...visual.series.map(({ name }, index): [string, string] => [`series ${index + 1}'s name`, name]),
      ];
      for (const [where, label] of labels) {
        const problem = wordsProblem(where, label, visualWordLimits.chartLabel);
        if (problem !== null) return problem;
      }
      const uneven = visual.series.find(({ values }) => values.length !== visual.xValues.length);
      return uneven === undefined
        ? null
        : `series "${uneven.name}" has ${uneven.values.length} values; there are ${visual.xValues.length} x values.`;
    }
    case "diagram": {
      for (const [index, { label, note }] of visual.steps.entries()) {
        const problem =
          wordsProblem(`step ${index + 1}'s label`, label, visualWordLimits.stepLabel) ??
          (note === undefined ? null : wordsProblem(`step ${index + 1}'s note`, note, visualWordLimits.stepNote));
        if (problem !== null) return problem;
      }
      return null;
    }
  }
}

function wordsProblem(where: string, text: string, limit: number): string | null {
  const words = countLabelWords(text);
  if (words <= limit) return null;
  const counted = hasHan(text) ? ", a Chinese character counting as half a word" : "";
  return `${where} has ${words} words${counted}: keep it to ${limit}.`;
}

// Without `workedOutFrom`, each chart value and numeric cell is in the text of a Document the Visual cites. A chart's
// x values place its points (years, steps) rather than report data, so they aren't matched. When no Document it cites
// has text (a scanned PDF, a copy gone missing), there is nothing to hold its numbers to, so they are kept unchecked.
function numbersProblem(visual: Visual, documentTexts: DocumentTexts): string | null {
  if (visual.workedOutFrom !== undefined) return null;
  const files = [...new Set(visual.sources.map(({ file }) => file))];
  const texts = files.map((file) => documentTexts.get(file) ?? "").filter((text) => text.trim() !== "");
  if (texts.length === 0) return null;
  const known = new Set(texts.flatMap(numbersIn));
  const written = numbersWritten(visual).find((value) => numbersIn(value).some((digits) => !known.has(digits)));
  return written === undefined
    ? null
    : `${written} isn't in the documents it cites (${files.join(", ")}): use their numbers, or say how they were worked out in workedOutFrom.`;
}

// The numbers the rule holds to the Documents, as the Visual writes them.
function numbersWritten(visual: Visual): string[] {
  switch (visual.kind) {
    case "table":
      return visual.rows.flat().filter(isNumericCell);
    case "chart":
      return visual.series.flatMap(({ values }) => values.map(plainNumber));
    case "diagram":
      return [];
  }
}

// A chart value as plain digits, never in exponent form.
function plainNumber(value: number): string {
  const plain = String(value);
  return /e/i.test(plain) ? value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 }) : plain;
}

function digitsOf(written: string): string {
  const [whole = "", decimals = ""] = written.replaceAll(",", "").split(".");
  const fraction = decimals.replace(/0+$/, "");
  const integer = whole.replace(/^0+(?=\d)/, "") || "0";
  return fraction === "" ? integer : `${integer}.${fraction}`;
}
