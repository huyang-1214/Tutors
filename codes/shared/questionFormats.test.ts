import { describe, expect, it } from "vitest";
import { allowedFormatsAt } from "./questionFormats";
import type { Level, QuestionFormat } from "./schemas";

// Every combination of ticked formats: [ticked, what a Question at Levels 1–2 may take, at Levels 3–4].
const combinations: [string, string, string][] = [
  ["open", "open", "open"],
  ["single", "single", "single"],
  ["multiple", "multiple", "multiple"],
  ["open single", "open single", "open"],
  ["open multiple", "open multiple", "open multiple"],
  ["single multiple", "single multiple", "multiple"],
  ["open single multiple", "open single multiple", "open multiple"],
];

const formats = (list: string): QuestionFormat[] => list.split(" ") as QuestionFormat[];
const levels: Level[] = [1, 2, 3, 4];

describe("the format-per-Level rule", () => {
  it.each(
    combinations.flatMap(([ticked, low, high]) =>
      levels.map((level) => [ticked, level, level <= 2 ? low : high] as const),
    ),
  )("with %s ticked, allows at Level %i: %s", (ticked, level, allowed) => {
    expect(allowedFormatsAt(formats(ticked), level)).toEqual(formats(allowed));
  });

  it("lists the allowed formats in the Setting's order, however they were ticked", () => {
    expect(allowedFormatsAt(["multiple", "single", "open"], 1)).toEqual(["open", "single", "multiple"]);
    expect(allowedFormatsAt(["multiple", "open"], 4)).toEqual(["open", "multiple"]);
  });
});
