import { describe, expect, it } from "vitest";
import type { BuildRoundReply } from "./replySchemas";
import { roundHardProblems, roundSoftProblems, type SlotFormats } from "./roundChecks";

type Written = BuildRoundReply["questions"][number];

const quote = { text: "Rain falls from clouds.", location: { file: "water.pdf", page: 3 } };
const fileNames = ["water.pdf", "notes.md"];

const single = (number: number, parts: Partial<Written> = {}): Written => ({
  number,
  format: "single",
  text: `Q${number}?`,
  choices: ["Warm wind", "The sun", "The moon"],
  correctIndexes: [1],
  explanation: "The sun heats the sea.",
  quote,
  ...parts,
});
const multiple = (number: number, parts: Partial<Written> = {}): Written =>
  single(number, { format: "multiple", correctIndexes: [0, 1], ...parts });
const open = (number: number): Written => ({ number, text: `Q${number}?` });

const slotsOf = (...formats: SlotFormats["formats"][]): SlotFormats[] =>
  formats.map((allowed, index) => ({ number: index + 1, formats: allowed }));
const reply = (...questions: Written[]): BuildRoundReply => ({ questions });

describe("the hard build-Round checks", () => {
  it("pass valid Questions in every format", () => {
    const slots = slotsOf(["open"], ["single"], ["multiple"]);
    expect(roundHardProblems(reply(open(1), single(2), multiple(3)), slots, fileNames)).toEqual([]);
  });

  it("count a Question with no format as open", () => {
    expect(roundHardProblems(reply(open(1)), slotsOf(["open"]), fileNames)).toEqual([]);
    expect(roundHardProblems(reply(open(1)), slotsOf(["multiple"]), fileNames)).toEqual([
      "question 1 is open, which its slot doesn't allow: write it as multiple.",
    ]);
  });

  it("refuse a format the slot doesn't allow, naming those it does", () => {
    expect(roundHardProblems(reply(single(1)), slotsOf(["open", "multiple"]), fileNames)).toEqual([
      "question 1 is single, which its slot doesn't allow: write it as open or multiple.",
    ]);
  });

  it("refuse a choice Question missing its parts", () => {
    const bare: Written = { number: 1, format: "multiple", text: "Q1?", choices: ["A b", "C d", "E f"] };
    expect(roundHardProblems(reply(bare), slotsOf(["multiple"]), fileNames)).toEqual([
      "question 1 is multiple, so it needs correctIndexes, explanation, quote.",
    ]);
  });

  it.each<[string, Written, string[]]>([
    ["a repeated index", multiple(1, { correctIndexes: [0, 0, 1] }), ["question 1 lists a correct index twice."]],
    [
      "an index past the options",
      single(1, { correctIndexes: [3] }),
      ["question 1 has a correct index past its 3 choices (they count from 0)."],
    ],
    [
      "two right options on a Single choice",
      single(1, { correctIndexes: [0, 1] }),
      ["question 1 is single, so it needs exactly one correct choice (got 2)."],
    ],
    [
      "one right option on a Multiple choice",
      multiple(1, { correctIndexes: [2] }),
      ["question 1 is multiple, so it needs at least two correct choices (got 1)."],
    ],
    [
      "no wrong option on a Multiple choice",
      multiple(1, { correctIndexes: [0, 1, 2] }),
      ["question 1 is multiple, so it needs at least one wrong choice (all 3 are correct)."],
    ],
    [
      "a quote from no Session Document",
      single(1, { quote: { ...quote, location: { file: "other.pdf", page: 1 } } }),
      ["question 1's quote cites other.pdf, which isn't one of the documents (water.pdf, notes.md)."],
    ],
  ])("refuse %s", (_case, question, problems) => {
    expect(roundHardProblems(reply(question), slotsOf(["single", "multiple"]), fileNames)).toEqual(problems);
  });

  it("name every problem of every Question, with the numbering", () => {
    const problems = roundHardProblems(
      reply(single(1, { correctIndexes: [0, 0] }), single(3)),
      slotsOf(["single"], ["open"]),
      fileNames,
    );
    expect(problems).toEqual([
      "number the questions 1 to 2, once each (got 1, 3).",
      "question 1 lists a correct index twice.",
    ]);
  });
});

describe("the soft build-Round checks", () => {
  it("ask for equal word counts on a choice Question's options, a Han character counting as a word", () => {
    const uneven = single(1, { choices: ["Wind", "The sun", "海水蒸发"] });
    expect(roundSoftProblems(reply(uneven), slotsOf(["single"]))).toEqual([
      "question 1 has choices of 1, 2, 4 words: give every choice the same number of words.",
    ]);
    const even = single(1, { choices: ["Warm wind", "The sun", "海水"] });
    expect(roundSoftProblems(reply(even), slotsOf(["single"]))).toEqual([]);
  });

  it("ask a Round of three or more slots that allow two formats to use two", () => {
    const both = ["open", "multiple"] as const;
    expect(roundSoftProblems(reply(open(1), open(2), open(3)), slotsOf(both, ["open"], ["open"]))).toEqual([
      "every question is open: use at least two formats across the round (the slots allow open or multiple).",
    ]);
    expect(roundSoftProblems(reply(open(1), open(2), multiple(3)), slotsOf(both, both, both))).toEqual([]);
  });

  it("don't ask for variety from fewer than three slots, or slots allowing one format", () => {
    const both = ["open", "multiple"] as const;
    expect(roundSoftProblems(reply(open(1), open(2)), slotsOf(both, both))).toEqual([]);
    expect(roundSoftProblems(reply(open(1), open(2), open(3)), slotsOf(["open"], ["open"], ["open"]))).toEqual([]);
  });
});
