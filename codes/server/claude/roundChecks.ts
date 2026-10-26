// The build-Round checks (guide §3.6), pure. Hard: each Question is numbered for a slot, in a format the slot allows,
// and a choice Question has every part, valid right options in the counts its format needs and a quote from a Session
// Document. Soft: a choice Question's options have equal word counts, and a Round of 3 or more slots uses at least two
// formats when its slots allow two. Every problem is named, so the one fix request covers them all.
import { questionFormatSchema, type QuestionFormat } from "../../shared/schemas";
import { countWords } from "../../shared/words";
import type { BuildRoundReply } from "./replySchemas";

// A slot by its number, with the formats its Question may take.
export type SlotFormats = { number: number; formats: readonly QuestionFormat[] };

type WrittenReply = BuildRoundReply["questions"][number];

// A Round needs at least this many slots for the variety check.
const varietyFrom = 3;

export function roundHardProblems(
  reply: BuildRoundReply,
  slots: readonly SlotFormats[],
  fileNames: readonly string[],
): string[] {
  const numbering = slotNumbersProblem(reply, slots.length);
  return [
    ...(numbering === null ? [] : [numbering]),
    ...reply.questions.flatMap((question) => questionProblems(question, slots, fileNames)),
  ];
}

export function roundSoftProblems(reply: BuildRoundReply, slots: readonly SlotFormats[]): string[] {
  const words = reply.questions.flatMap(({ number, format, choices }) => {
    if (!isChoice(format) || choices === undefined) return [];
    const counts = choices.map(countWords);
    if (new Set(counts).size <= 1) return [];
    return [
      `question ${number} has choices of ${counts.join(", ")} words: give every choice the same number of words.`,
    ];
  });
  const used = new Set(reply.questions.map(({ format }) => format ?? "open"));
  const variety =
    needsVariety(slots) && used.size < 2
      ? [
          `every question is ${[...used].join("")}: use at least two formats across the round (the slots allow ${orList(allowedIn(slots))}).`,
        ]
      : [];
  return [...words, ...variety];
}

// Whether the Round must use at least two formats: it has 3 or more slots, which allow two formats between them.
export function needsVariety(slots: readonly SlotFormats[]): boolean {
  return slots.length >= varietyFrom && allowedIn(slots).length >= 2;
}

// Every format some slot allows, in the Setting's order.
function allowedIn(slots: readonly SlotFormats[]): QuestionFormat[] {
  return questionFormatSchema.options.filter((format) => slots.some(({ formats }) => formats.includes(format)));
}

function questionProblems(
  question: WrittenReply,
  slots: readonly SlotFormats[],
  fileNames: readonly string[],
): string[] {
  const { number, format = "open", choices, correctIndexes, explanation, quote } = question;
  const which = `question ${number}`;
  const slot = slots.find((candidate) => candidate.number === number);
  // A number that is no slot's is the numbering problem's.
  if (slot === undefined) return [];
  if (!slot.formats.includes(format)) {
    return [`${which} is ${format}, which its slot doesn't allow: write it as ${orList(slot.formats)}.`];
  }
  if (!isChoice(format)) return [];

  const missing = Object.entries({ choices, correctIndexes, explanation, quote })
    .filter(([, part]) => part === undefined)
    .map(([name]) => name);
  if (missing.length > 0) return [`${which} is ${format}, so it needs ${missing.join(", ")}.`];
  if (choices === undefined || correctIndexes === undefined || quote === undefined) return [];

  const problems: string[] = [];
  if (new Set(correctIndexes).size !== correctIndexes.length) problems.push(`${which} lists a correct index twice.`);
  if (correctIndexes.some((index) => index >= choices.length)) {
    problems.push(`${which} has a correct index past its ${choices.length} choices (they count from 0).`);
  }
  const right = new Set(correctIndexes).size;
  if (format === "single" && right !== 1) {
    problems.push(`${which} is single, so it needs exactly one correct choice (got ${right}).`);
  }
  if (format === "multiple" && right < 2) {
    problems.push(`${which} is multiple, so it needs at least two correct choices (got ${right}).`);
  }
  if (format === "multiple" && right >= choices.length) {
    problems.push(`${which} is multiple, so it needs at least one wrong choice (all ${choices.length} are correct).`);
  }
  if (!fileNames.includes(quote.location.file)) {
    problems.push(
      `${which}'s quote cites ${quote.location.file}, which isn't one of the documents (${fileNames.join(", ")}).`,
    );
  }
  return problems;
}

// One Question per slot: the numbers are exactly 1 to the slot count.
function slotNumbersProblem(reply: BuildRoundReply, slotCount: number): string | null {
  const numbers = reply.questions.map(({ number }) => number).sort((a, b) => a - b);
  if (numbers.length === slotCount && numbers.every((number, index) => number === index + 1)) return null;
  const expected = slotCount === 1 ? "number the question 1" : `number the questions 1 to ${slotCount}, once each`;
  return `${expected} (got ${numbers.join(", ")}).`;
}

function isChoice(format: QuestionFormat | undefined): format is "single" | "multiple" {
  return format === "single" || format === "multiple";
}

// "open", "open or multiple", "open, single or multiple".
export function orList(formats: readonly QuestionFormat[]): string {
  return formats.length <= 1 ? formats.join("") : `${formats.slice(0, -1).join(", ")} or ${formats.at(-1)}`;
}
