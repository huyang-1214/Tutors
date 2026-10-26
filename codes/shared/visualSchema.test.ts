// The Visual schema: the shape and limits of a table, chart or diagram, and where a Lesson holds one.
import { describe, expect, it } from "vitest";
import { lessonContentSchema, lessonSchema, visualSchema, type Visual } from "./schemas";

const sources = [{ file: "interest.pdf", page: 2 }];

const table: Visual = {
  kind: "table",
  summary: "Compound interest pulls ahead of simple interest every year.",
  sources,
  columns: ["Year", "Simple", "Compound"],
  rows: [
    ["1", "£1,050", "£1,050"],
    ["10", "£1,500", "£1,628.89"],
  ],
};

const chart: Visual = {
  kind: "chart",
  chartKind: "line",
  summary: "The gap between the two widens every year.",
  sources,
  xLabel: "Year",
  yLabel: "Balance (£)",
  xValues: [0, 5, 10],
  series: [
    { name: "Simple", values: [1000, 1250, 1500] },
    { name: "Compound", values: [1000, 1276.28, 1628.89] },
  ],
};

const diagram: Visual = {
  kind: "diagram",
  summary: "Water goes round from the sea to the sky and back.",
  sources,
  steps: [{ label: "Evaporation", note: "The sun heats the sea." }, { label: "Condensation" }, { label: "Rain" }],
  loops: true,
};

const parses = (visual: unknown) => visualSchema.safeParse(visual).success;

describe("the Visual schema", () => {
  it("takes a table, a line or bar chart and a diagram", () => {
    expect(parses(table)).toBe(true);
    expect(parses(chart)).toBe(true);
    expect(parses({ ...chart, chartKind: "bar", xValues: ["Simple", "Compound", "Both"] })).toBe(true);
    expect(parses(diagram)).toBe(true);
    expect(parses({ ...table, workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%" })).toBe(true);
  });

  it("rejects any other kind, and a pie chart", () => {
    expect(parses({ ...table, kind: "picture" })).toBe(false);
    expect(parses({ ...chart, chartKind: "pie" })).toBe(false);
  });

  it("needs a summary and at least one source", () => {
    expect(parses({ ...table, summary: "" })).toBe(false);
    expect(parses({ ...table, sources: [] })).toBe(false);
    const { sources: _sources, ...unsourced } = table;
    expect(parses(unsourced)).toBe(false);
  });

  it("holds a table to 2–8 columns and 1–20 rows", () => {
    expect(parses({ ...table, columns: ["Only"] })).toBe(false);
    expect(parses({ ...table, columns: Array.from({ length: 9 }, (_, index) => `C${index}`) })).toBe(false);
    expect(parses({ ...table, rows: [] })).toBe(false);
    expect(parses({ ...table, rows: Array.from({ length: 21 }, () => ["1", "2", "3"]) })).toBe(false);
    expect(parses({ ...table, rows: Array.from({ length: 20 }, () => ["1", "2", "3"]) })).toBe(true);
  });

  it("holds a chart to 1–4 series of numbers and at most 40 points", () => {
    const series = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ name: `S${index}`, values: [1, 2, 3] }));
    expect(parses({ ...chart, series: [] })).toBe(false);
    expect(parses({ ...chart, series: series(4) })).toBe(true);
    expect(parses({ ...chart, series: series(5) })).toBe(false);
    expect(parses({ ...chart, series: [{ name: "Simple", values: ["1000", "1250", "1500"] }] })).toBe(false);
    expect(parses({ ...chart, xValues: Array.from({ length: 41 }, (_, index) => index) })).toBe(false);
    expect(parses({ ...chart, xLabel: "" })).toBe(false);
  });

  it("holds a diagram to a chain of 2–8 steps", () => {
    const steps = (count: number) => Array.from({ length: count }, (_, index) => ({ label: `Step ${index}` }));
    expect(parses({ ...diagram, steps: steps(1) })).toBe(false);
    expect(parses({ ...diagram, steps: steps(8) })).toBe(true);
    expect(parses({ ...diagram, steps: steps(9) })).toBe(false);
    const { loops: _loops, ...unsaid } = diagram;
    expect(parses(unsaid)).toBe(false);
  });
});

describe("a Lesson's Visuals", () => {
  const content = {
    title: "Compound interest",
    whyItMatters: "Savings grow faster than you think.",
    sections: [{ heading: "What it is", text: "Interest on interest.", sources }],
    example: { text: "£1,000 at 5% for 10 years.", source: sources[0] },
    recap: ["Interest earns interest."],
    buildsOnIdeaIds: [],
    referenceEntries: [{ label: "Formula", text: "$A = P(1 + r)^t$" }],
  };

  it("may sit on a section and on the Example", () => {
    const withVisuals = {
      ...content,
      sections: [{ ...content.sections[0], visual: table }],
      example: { ...content.example, visual: chart },
    };
    expect(lessonContentSchema.parse(withVisuals)).toEqual(withVisuals);
  });

  it("are not needed: a Lesson saved before Visuals loads unchanged", () => {
    const saved = {
      number: 1,
      kind: "idea",
      ideaIds: ["i1"],
      createdAt: "2026-10-25T10:00:00.000Z",
      fileName: "0001-compound-interest.html",
      content,
      quiz: [0, 1].map(() => ({
        question: "Which grows faster?",
        kind: "single",
        choices: ["Compound", "Simple", "Neither"],
        correctIndexes: [0],
        explanation: "Interest earns interest.",
      })),
    };
    expect(lessonSchema.parse(saved)).toEqual(saved);
  });
});
