// The Visual checks: the limits zod can't state, the word limits, the numbers rule, and dropping the Visuals that
// still break them.
import { describe, expect, it } from "vitest";
import type { Visual } from "./schemas";
import {
  isNumericCell,
  lessonVisualsProblem,
  numbersIn,
  visualProblem,
  withoutBadVisuals,
  type DocumentTexts,
} from "./visualChecks";

const documents: DocumentTexts = new Map([
  [
    "interest.pdf",
    "£1,000 saved at 5% a year. After 5 years simple interest gives £1,250 and compound interest £1,276.28; " +
      "after 10 years simple interest gives £1,500.00 and compound interest £1,628.89.",
  ],
  ["rates.md", "The base rate was 0.25 in 2020 and 4.5 in 2023."],
  // A scanned PDF: a Document with no text.
  ["scan.pdf", ""],
]);

const sources = [{ file: "interest.pdf", page: 2 }];

const table: Visual = {
  kind: "table",
  summary: "Compound interest pulls ahead of simple interest every year.",
  sources,
  columns: ["Year", "Simple", "Compound"],
  rows: [
    ["5 years", "—", "£1,276.28"],
    ["10 years", "£1,500", "£1,628.89"],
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

const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

describe("the shape check", () => {
  it("passes a table whose every row is as long as its columns", () => {
    expect(visualProblem(table, documents)).toBeNull();
  });

  it("rejects a row shorter or longer than the columns", () => {
    const short = { ...table, rows: [["10 years", "£1,500"]] };
    const long = { ...table, rows: [table.rows[0]!, ["10 years", "£1,500", "£1,628.89", "extra"]] };
    expect(visualProblem(short, documents)).toBe("row 1 has 2 cells; the table has 3 columns.");
    expect(visualProblem(long, documents)).toBe("row 2 has 4 cells; the table has 3 columns.");
  });

  it("rejects a Visual breaking its schema, saying where", () => {
    expect(visualProblem({ ...diagram, steps: [{ label: "Rain" }] }, documents)).toBe(
      "steps: Too small: expected array to have >=2 items.",
    );
    expect(visualProblem({ ...table, kind: "map" }, documents)).toMatch(/^kind: /);
    expect(visualProblem("a table", documents)).toMatch(/^it: /);
  });

  it("rejects a series with more or fewer values than there are x values", () => {
    const uneven = { ...chart, series: [chart.series[0]!, { name: "Compound", values: [1000, 1628.89] }] };
    expect(visualProblem(uneven, documents)).toBe('series "Compound" has 2 values; there are 3 x values.');
  });
});

describe("the label check", () => {
  it("holds a diagram's step labels to 6 words and its notes to 15", () => {
    expect(
      visualProblem({ ...diagram, steps: [{ label: words(6), note: words(15) }, { label: "Rain" }] }, documents),
    ).toBeNull();
    expect(visualProblem({ ...diagram, steps: [{ label: words(7) }, { label: "Rain" }] }, documents)).toBe(
      "step 1's label has 7 words: keep it to 6.",
    );
    expect(
      visualProblem({ ...diagram, steps: [{ label: "Sun" }, { label: "Rain", note: words(16) }] }, documents),
    ).toBe("step 2's note has 16 words: keep it to 15.");
  });

  it("counts each Han character as half a word", () => {
    const label = "海水受热蒸发成水汽升到空中"; // 13 characters
    expect(
      visualProblem({ ...diagram, steps: [{ label: label.slice(0, 12) }, { label: "降雨" }] }, documents),
    ).toBeNull();
    expect(visualProblem({ ...diagram, steps: [{ label }, { label: "降雨" }] }, documents)).toBe(
      "step 1's label has 6.5 words, a Chinese character counting as half a word: keep it to 6.",
    );
    // The full stop is a word of its own.
    const summary = "水".repeat(78);
    expect(visualProblem({ ...diagram, summary: `${summary}。` }, documents)).toBeNull();
    expect(visualProblem({ ...diagram, summary: `${summary}水。` }, documents)).toBe(
      "the summary has 40.5 words, a Chinese character counting as half a word: keep it to 40.",
    );
  });

  it("holds a table's cells and headers to 20 words", () => {
    const wordy = { ...table, rows: [["5 years", words(21), "£1,276.28"]] };
    expect(visualProblem(wordy, documents)).toBe("row 1, cell 2 has 21 words: keep it to 20.");
    expect(visualProblem({ ...table, columns: ["Year", words(21), "Compound"] }, documents)).toBe(
      "column 2's header has 21 words: keep it to 20.",
    );
  });

  it("holds a chart's axis labels, x labels and series names to 10 words", () => {
    expect(visualProblem({ ...chart, yLabel: words(11) }, documents)).toBe("yLabel has 11 words: keep it to 10.");
    expect(
      visualProblem({ ...chart, xValues: ["Now", words(11), "Later"], workedOutFrom: "Estimates" }, documents),
    ).toBe("x value 2 has 11 words: keep it to 10.");
  });

  it("holds the summary to one sentence of at most 40 words", () => {
    expect(visualProblem({ ...diagram, summary: `${words(40)}.` }, documents)).toBeNull();
    expect(visualProblem({ ...diagram, summary: `${words(41)}.` }, documents)).toBe(
      "the summary has 41 words: keep it to 40.",
    );
    expect(visualProblem({ ...diagram, summary: "Water rises. Then it falls." }, documents)).toBe(
      "the summary must be one sentence.",
    );
    expect(visualProblem({ ...diagram, summary: "水上升。然后落下。" }, documents)).toBe(
      "the summary must be one sentence.",
    );
    // A decimal point ends no sentence.
    expect(
      visualProblem({ ...table, summary: "Compound interest gives £1,628.89 after 10 years." }, documents),
    ).toBeNull();
  });
});

describe("the numbers check", () => {
  it("passes a chart and a table whose every number is in a Document they cite", () => {
    expect(visualProblem(chart, documents)).toBeNull();
    expect(visualProblem(table, documents)).toBeNull();
  });

  it("rejects a chart value that isn't in the Documents", () => {
    const invented = { ...chart, series: [chart.series[0]!, { name: "Compound", values: [1000, 1276.28, 1700] }] };
    expect(visualProblem(invented, documents)).toBe(
      "1700 isn't in the documents it cites (interest.pdf): use their numbers, or say how they were worked out in workedOutFrom.",
    );
  });

  it("rejects a numeric cell that isn't in the Documents, but leaves text with numbers in it alone", () => {
    const invented = { ...table, rows: [["Year 7", "£1,350", "£1,407.10"]] };
    expect(visualProblem(invented, documents)).toBe(
      "£1,350 isn't in the documents it cites (interest.pdf): use their numbers, or say how they were worked out in workedOutFrom.",
    );
  });

  it("looks only in the Documents the Visual cites", () => {
    const rates: Visual = { ...chart, xValues: [2020, 2023], series: [{ name: "Base rate", values: [0.25, 4.5] }] };
    expect(visualProblem(rates, documents)).toMatch(/^0\.25 isn't in the documents it cites \(interest\.pdf\)/);
    expect(visualProblem({ ...rates, sources: [...sources, { file: "rates.md" }] }, documents)).toBeNull();
  });

  it("compares digits without thousands separators, with or without trailing zeros", () => {
    // The Documents write £1,500.00 and £1,000.
    const plain = { ...chart, series: [{ name: "Simple", values: [1000, 1500, 1500] }] };
    expect(visualProblem(plain, documents)).toBeNull();
    const padded = { ...table, rows: [["10 years", "1500.0", "1,628.890"]] };
    expect(visualProblem(padded, documents)).toBeNull();
    // A trailing zero before the point is a different number.
    const tenfold = { ...table, rows: [["10 years", "£15,000", "£1,628.89"]] };
    expect(visualProblem(tenfold, documents)).toMatch(/^£15,000 isn't in the documents/);
  });

  it("matches no numbers when the Visual says how they were worked out", () => {
    const workedOut = {
      ...chart,
      workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
      series: [{ name: "Compound", values: [1000, 1102.5, 1215.51] }],
    };
    expect(visualProblem(workedOut, documents)).toBeNull();
  });

  it("keeps the numbers unchecked when no Document it cites has text (a scanned PDF)", () => {
    const invented = { ...chart, series: [{ name: "Simple", values: [1, 2, 3] }] };
    expect(visualProblem({ ...invented, sources: [{ file: "scan.pdf" }] }, documents)).toBeNull();
    // A text layer of only spaces and line breaks is no text.
    const blank: DocumentTexts = new Map([...documents, ["blank.pdf", " \n\f "]]);
    expect(visualProblem({ ...invented, sources: [{ file: "blank.pdf" }, { file: "scan.pdf" }] }, blank)).toBeNull();
  });

  it("still holds the shape and labels of a Visual citing only Documents with no text", () => {
    const wordy = { ...chart, sources: [{ file: "scan.pdf" }], yLabel: words(11) };
    expect(visualProblem(wordy, documents)).toBe("yLabel has 11 words: keep it to 10.");
  });

  it("holds the numbers to the cited Documents that have text when only some do", () => {
    const mixed = [...sources, { file: "scan.pdf" }];
    expect(visualProblem({ ...chart, sources: mixed }, documents)).toBeNull();
    const invented = { ...chart, sources: mixed, series: [{ name: "Simple", values: [1000, 1250, 1700] }] };
    expect(visualProblem(invented, documents)).toBe(
      "1700 isn't in the documents it cites (interest.pdf, scan.pdf): use their numbers, or say how they were worked out in workedOutFrom.",
    );
  });
});

describe("the sources check", () => {
  it("rejects a source that isn't one of the Session's Documents, whatever the Visual's numbers", () => {
    const elsewhere = [...sources, { file: "notes.docx", page: 1 }, { file: "other.pdf" }];
    expect(visualProblem({ ...chart, sources: elsewhere }, documents)).toBe(
      "notes.docx, other.pdf aren't documents of this session; cite only interest.pdf, rates.md, scan.pdf.",
    );
    expect(visualProblem({ ...diagram, sources: [{ file: "other.pdf" }] }, documents)).toBe(
      "other.pdf isn't a document of this session; cite only interest.pdf, rates.md, scan.pdf.",
    );
    expect(
      visualProblem({ ...diagram, workedOutFrom: "Estimates", sources: [{ file: "other.pdf" }] }, documents),
    ).toMatch(/^other\.pdf isn't a document/);
  });
});

describe("numbersIn", () => {
  it("reads each number as its digits: no thousands separators, sign or trailing zeros", () => {
    expect(numbersIn("£1,628.89, 1,500.00 and -3.50; 0.25 or .5, 007 and 12,34")).toEqual([
      "1628.89",
      "1500",
      "3.5",
      "0.25",
      "0.5",
      "7",
      "12",
      "34",
    ]);
  });

  it("reads full-width digits", () => {
    expect(numbersIn("增长了１２％")).toEqual(["12"]);
  });
});

describe("isNumericCell", () => {
  it("is a number with at most a sign, a currency symbol and a unit", () => {
    expect(["£1,628.89", "5%", "-3.2", "1,500 kg", "100元", "20 years"].every(isNumericCell)).toBe(true);
    expect(["Year 7", "$x^2$", "10–20", "about 5", "Compound"].some(isNumericCell)).toBe(false);
  });
});

describe("a Lesson reply's Visuals", () => {
  const reply = {
    title: "Compound interest",
    sections: [
      { heading: "What it is", text: "Interest on interest.", visual: table },
      { heading: "How it grows", text: "Faster every year." },
      {
        heading: "The cycle",
        text: "It goes round.",
        visual: { ...diagram, steps: [{ label: words(7) }, { label: "Rain" }] },
      },
      { heading: "Too long", text: "Rows and rows.", visual: { ...table, rows: Array(21).fill(table.rows[1]) } },
    ],
    example: { text: "£1,000 at 5%.", visual: { ...chart, series: [{ name: "Simple", values: [1, 2, 3] }] } },
  };

  it("names every Visual's problem, saying which Visual has it", () => {
    expect(lessonVisualsProblem(reply, documents)).toBe(
      "section 3's visual: step 1's label has 7 words: keep it to 6. " +
        "section 4's visual: rows: Too big: expected array to have <=20 items. " +
        "the example's visual: 1 isn't in the documents it cites (interest.pdf): use their numbers, or say how they were worked out in workedOutFrom.",
    );
    expect(lessonVisualsProblem({ ...reply, sections: reply.sections.slice(0, 2) }, documents)).toMatch(
      /^the example's visual: 1 isn't in the documents it cites/,
    );
    const example = { text: "Ok." };
    expect(lessonVisualsProblem({ ...reply, sections: reply.sections.slice(0, 2), example }, documents)).toBeNull();
  });

  it("drops each Visual that breaks a rule, keeping the rest of the Lesson as it is", () => {
    expect(withoutBadVisuals(reply, documents)).toEqual({
      title: "Compound interest",
      sections: [
        { heading: "What it is", text: "Interest on interest.", visual: table },
        { heading: "How it grows", text: "Faster every year." },
        { heading: "The cycle", text: "It goes round." },
        { heading: "Too long", text: "Rows and rows." },
      ],
      example: { text: "£1,000 at 5%." },
    });
  });

  it("leaves a reply whose Visuals are fine unchanged", () => {
    const fine = { ...reply, sections: reply.sections.slice(0, 2), example: { text: "£1,000 at 5%.", visual: chart } };
    expect(withoutBadVisuals(fine, documents)).toEqual(fine);
  });
});
