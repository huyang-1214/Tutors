// The format-per-Level rule: which of the Grill question formats a Question at a Level may take. Single choice is
// guessed right too often for Apply and Grill level, so there a Question is Open answer or Multiple choice, whichever is
// ticked; Single choice is used at every Level only when it is the only format ticked.
import { questionFormatSchema, type Level, type QuestionFormat } from "./schemas";

// The formats a Question at `level` may take, from those ticked, in the Setting's order (open, single, multiple).
export function allowedFormatsAt(formats: readonly QuestionFormat[], level: Level): QuestionFormat[] {
  const ticked = questionFormatSchema.options.filter((format) => formats.includes(format));
  if (level <= 2) return ticked;
  const strict = ticked.filter((format) => format !== "single");
  return strict.length > 0 ? strict : ticked;
}
