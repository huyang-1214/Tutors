// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Visual } from "./schemas";
import { renderVisual } from "./visualRenderer";

// The rendered HTML, parsed, to look at it as a browser would.
function parsed(html: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = html;
  return container;
}

const sources = [{ file: "interest.pdf", page: 2 }];

const interestTable: Visual = {
  kind: "table",
  summary: "Compound interest pulls ahead of simple interest.",
  sources,
  columns: ["Kind", "After 10 years", "Rule"],
  rows: [
    ["Simple interest", "£1,500", "$A = P(1 + rt)$"],
    ["Compound interest", "£1,628.89", "$A = P(1 + r)^t$"],
  ],
};

describe("a table", () => {
  it("draws a header row and a row per row of cells, numbers right-aligned", () => {
    const visual = parsed(renderVisual(interestTable, [], "en"));

    const headers = [...visual.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(headers).toEqual(["Kind", "After 10 years", "Rule"]);
    const rows = [...visual.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(2);
    expect([...rows[0]!.querySelectorAll("td")].map((td) => td.textContent?.slice(0, 15))).toEqual([
      "Simple interest",
      "£1,500",
      expect.any(String),
    ]);
    expect(rows[1]!.querySelectorAll("td")[1]!.classList.contains("number")).toBe(true);
    expect(rows[1]!.querySelectorAll("td")[0]!.classList.contains("number")).toBe(false);
  });

  it("scrolls sideways in a wrapper, with its summary under it", () => {
    const visual = parsed(renderVisual(interestTable, [], "en"));

    expect(visual.querySelector(".visual-scroll > table")).not.toBeNull();
    expect(visual.querySelector("figure figcaption .visual-summary")?.textContent).toBe(
      "Compound interest pulls ahead of simple interest.",
    );
  });

  it("renders maths and the glossary's terms in its cells", () => {
    const glossary = [{ term: "compound interest", definition: "Interest on interest." }];
    const visual = parsed(renderVisual(interestTable, glossary, "en"));

    const cells = visual.querySelectorAll("tbody td");
    expect(cells[2]!.querySelector(".katex .katex-html")).not.toBeNull();
    expect(cells[2]!.querySelector('annotation[encoding="application/x-tex"]')?.textContent).toBe("A = P(1 + rt)");
    expect(cells[3]!.querySelector(".glossary-term .glossary-tip")?.textContent).toBe("Interest on interest.");
  });

  it("renders its maths as MathML alone when asked, for the saved pages", () => {
    const visual = parsed(renderVisual(interestTable, [], "en", { maths: "mathml" }));

    expect(visual.querySelectorAll("tbody td math")).toHaveLength(2);
    expect(visual.querySelector(".katex-html")).toBeNull();
  });

  it("escapes whatever its cells hold, so it never carries a script", () => {
    const html = renderVisual(
      { ...interestTable, columns: ["<script>alert(1)</script>", "b"], rows: [[`<img src=x onerror="x()">`, "1"]] },
      [],
      "en",
    );

    expect(html).not.toMatch(/<script|<img/i);
    expect(parsed(html).querySelector("th")?.textContent).toBe("<script>alert(1)</script>");
  });
});

const growthChart: Visual = {
  kind: "chart",
  summary: "Compound interest grows faster every year.",
  sources,
  workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
  chartKind: "line",
  xLabel: "Years",
  yLabel: "Balance (£)",
  xValues: [0, 5, 10],
  series: [
    { name: "Simple", values: [1000, 1250, 1500] },
    { name: "Compound", values: [1000, 1276.28, 1628.89] },
  ],
};

// The text of each element matching the selector, in order.
const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((e) => e.textContent);

describe("a line chart", () => {
  it("is an image labelled with its summary", () => {
    const svg = parsed(renderVisual(growthChart, [], "en")).querySelector("svg");

    expect(svg?.getAttribute("role")).toBe("img");
    expect(svg?.getAttribute("aria-label")).toBe("Compound interest grows faster every year.");
    expect(svg?.getAttribute("viewBox")).toMatch(/^0 0 \d+ \d+$/);
  });

  it("is labelled in plain text: maths without its $ signs, no emphasis marks, glossary terms as their words", () => {
    const summary = "**Compound interest** grows as $A = P(1 + r)^t$, *faster* every year.";
    const glossary = [{ term: "compound interest", definition: "Interest on interest." }];
    const label = (visual: Visual) =>
      parsed(renderVisual(visual, glossary, "en"))
        .querySelector("svg")
        ?.getAttribute("aria-label");

    expect(label({ ...growthChart, summary })).toBe("Compound interest grows as A = P(1 + r)^t, faster every year.");
    expect(label({ kind: "diagram", summary, sources, steps: [{ label: "a" }, { label: "b" }], loops: false })).toBe(
      "Compound interest grows as A = P(1 + r)^t, faster every year.",
    );
  });

  it("labels both axes, and ticks the y axis at round numbers covering the values", () => {
    const svg = parsed(renderVisual(growthChart, [], "en")).querySelector("svg")!;

    expect(texts(svg, ".visual-axis-label")).toEqual(["Years", "Balance (£)"]);
    expect(texts(svg, ".visual-x-tick")).toEqual(["0", "5", "10"]);
    expect(texts(svg, ".visual-y-tick")).toEqual([
      "1,000",
      "1,100",
      "1,200",
      "1,300",
      "1,400",
      "1,500",
      "1,600",
      "1,700",
    ]);
  });

  it("starts the y axis at zero when the values are near it", () => {
    const chart: Visual = { ...growthChart, series: [{ name: "Rain", values: [5, 50, 100] }] };
    const svg = parsed(renderVisual(chart, [], "en")).querySelector("svg")!;

    expect(texts(svg, ".visual-y-tick")).toEqual(["0", "20", "40", "60", "80", "100"]);
  });

  it("tells its series apart by dash pattern and marker, not by colour alone", () => {
    const svg = parsed(renderVisual(growthChart, [], "en")).querySelector("svg")!;

    const series = [...svg.querySelectorAll(".visual-series")];
    expect(series).toHaveLength(2);
    const dashes = series.map((s) => s.querySelector(".visual-line")?.getAttribute("stroke-dasharray") ?? "none");
    expect(new Set(dashes).size).toBe(2);
    const markers = series.map((s) => [...s.querySelectorAll(".visual-marker")]);
    expect(markers.map((m) => m.length)).toEqual([3, 3]);
    const shapes = markers.map((m) => m[0]!.outerHTML.replace(/\s(x|y|cx|cy|d|points)="[^"]*"/g, ""));
    expect(shapes[0]).not.toBe(shapes[1]);
  });

  it("has a legend when it has more than one series, showing each one's line", () => {
    const visual = parsed(renderVisual(growthChart, [], "en"));

    expect(texts(visual, ".visual-legend li")).toEqual(["Simple", "Compound"]);
    expect(visual.querySelectorAll(".visual-legend li svg .visual-line")).toHaveLength(2);
    const single = parsed(renderVisual({ ...growthChart, series: [growthChart.series[0]!] }, [], "en"));
    expect(single.querySelector(".visual-legend")).toBeNull();
  });

  it("folds its exact numbers away in a table under Show the numbers", () => {
    const details = parsed(renderVisual(growthChart, [], "en")).querySelector("details")!;

    expect(details.querySelector("summary")?.textContent).toBe("Show the numbers");
    expect(texts(details, "thead th")).toEqual(["Years", "Simple", "Compound"]);
    expect([...details.querySelectorAll("tbody tr")].map((tr) => texts(tr, "th, td"))).toEqual([
      ["0", "1,000", "1,000"],
      ["5", "1,250", "1,276.28"],
      ["10", "1,500", "1,628.89"],
    ]);
  });

  it("shows only every few x values when there are too many to fit, all of them in its numbers", () => {
    const years = Array.from({ length: 40 }, (_, at) => 1990 + at);
    const chart: Visual = { ...growthChart, xValues: years, series: [{ name: "Rain", values: years.map(() => 5) }] };
    const visual = parsed(renderVisual(chart, [], "en"));

    const shown = texts(visual, "svg .visual-x-tick");
    expect(shown.length).toBeLessThan(20);
    expect(shown[0]).toBe("1990");
    expect(visual.querySelectorAll("details tbody tr")).toHaveLength(40);
  });

  it("is labelled in Chinese, its numbers unchanged", () => {
    const chart: Visual = {
      ...growthChart,
      summary: "复利每年增长得更快。",
      xLabel: "年",
      yLabel: "余额（英镑）",
      series: [
        { name: "单利", values: [1000, 1250, 1500] },
        { name: "复利", values: [1000, 1276.28, 1628.89] },
      ],
    };
    const visual = parsed(renderVisual(chart, [], "zh"));

    expect(visual.querySelector("svg")?.getAttribute("aria-label")).toBe("复利每年增长得更快。");
    expect(texts(visual, "svg .visual-axis-label")).toEqual(["年", "余额（英镑）"]);
    expect(texts(visual, ".visual-legend li")).toEqual(["单利", "复利"]);
    expect(visual.querySelector("details summary")?.textContent).toBe("显示数据");
    expect(texts(visual, "details tbody tr:last-child td")).toEqual(["1,500", "1,628.89"]);
  });
});

const rainChart: Visual = {
  kind: "chart",
  summary: "Rain falls most in winter in both towns.",
  sources,
  chartKind: "bar",
  xLabel: "Season",
  yLabel: "Rain (mm)",
  xValues: ["Winter", "Spring", "Summer"],
  series: [
    { name: "Leeds", values: [240, 150, 120] },
    { name: "York", values: [200, 130, 90] },
  ],
};

describe("a bar chart", () => {
  // Each bar's series, x value index and drawn height, read from the SVG.
  const bars = (svg: Element) =>
    [...svg.querySelectorAll(".visual-series")].map((series) =>
      [...series.querySelectorAll(".visual-bar")].map((bar) => ({
        x: Number(bar.getAttribute("x")),
        top: Number(bar.getAttribute("y")),
        height: Number(bar.getAttribute("height")),
        fill: bar.getAttribute("fill"),
      })),
    );

  it("draws a group of bars per x value, a bar per series, from zero", () => {
    const svg = parsed(renderVisual(rainChart, [], "en")).querySelector("svg")!;

    const [leeds, york] = bars(svg);
    expect(leeds).toHaveLength(3);
    expect(york).toHaveLength(3);
    expect(texts(svg, ".visual-x-tick")).toEqual(["Winter", "Spring", "Summer"]);
    expect(texts(svg, ".visual-y-tick")[0]).toBe("0");
    // Side by side in each group, and as tall as their values.
    expect(york![0]!.x).toBeGreaterThan(leeds![0]!.x);
    expect(leeds![1]!.x).toBeGreaterThan(york![0]!.x);
    expect(leeds![0]!.height / york![0]!.height).toBeCloseTo(240 / 200, 1);
    expect(leeds![0]!.top + leeds![0]!.height).toBeCloseTo(york![2]!.top + york![2]!.height, 1);
  });

  it("fills each series' bars with a pattern of its own, defined in the drawing", () => {
    const visual = parsed(renderVisual(rainChart, [], "en"));
    const svg = visual.querySelector("svg")!;

    const fills = bars(svg).map((series) => new Set(series.map(({ fill }) => fill)));
    expect(fills.map((fill) => fill.size)).toEqual([1, 1]);
    const [leedsFill, yorkFill] = fills.map((fill) => [...fill][0]);
    expect(leedsFill).not.toBe(yorkFill);
    const patternId = /^url\(#(.+)\)$/.exec(yorkFill ?? "")?.[1];
    expect(svg.querySelector(`pattern[id="${patternId}"]`)).not.toBeNull();
    // The legend shows the same fills.
    expect([...visual.querySelectorAll(".visual-legend .visual-bar")].map((bar) => bar.getAttribute("fill"))).toEqual([
      leedsFill,
      yorkFill,
    ]);
  });

  it("gives different charts' patterns different ids, so two on one page don't mix", () => {
    const id = (chart: Visual) => parsed(renderVisual(chart, [], "en")).querySelector("pattern")?.id;

    expect(id(rainChart)).not.toBe(id({ ...rainChart, summary: "Another chart." }));
  });

  it("draws a bar below zero downwards", () => {
    const chart: Visual = { ...rainChart, series: [{ name: "Change", values: [20, -10, 5] }] };
    const svg = parsed(renderVisual(chart, [], "en")).querySelector("svg")!;

    const [winter, spring] = bars(svg)[0]!;
    expect(spring!.top).toBeCloseTo(winter!.top + winter!.height, 1);
    expect(texts(svg, ".visual-y-tick")).toContain("-10");
  });

  it("wraps long x labels under their bars rather than leaving any out", () => {
    const labels = [
      "Simple interest",
      "Compound interest",
      "Monthly compounding",
      "Daily compounding",
      "Bonds",
      "Shares",
    ];
    const chart: Visual = { ...rainChart, xValues: labels, series: [{ name: "Gain", values: [1, 2, 3, 4, 5, 6] }] };
    const svg = parsed(renderVisual(chart, [], "en")).querySelector("svg")!;

    const ticks = [...svg.querySelectorAll(".visual-x-tick")];
    expect(ticks.map((tick) => texts(tick, "tspan").join(" "))).toEqual(labels);
    expect(ticks[1]!.querySelectorAll("tspan")).toHaveLength(2);
  });

  it("folds away its numbers too", () => {
    const details = parsed(renderVisual(rainChart, [], "en")).querySelector("details")!;

    expect(texts(details, "tbody th")).toEqual(["Winter", "Spring", "Summer"]);
  });
});

const waterCycle: Visual = {
  kind: "diagram",
  summary: "Water goes round from the sea to the sky and back.",
  sources,
  steps: [
    { label: "Evaporation", note: "The sun warms the sea" },
    { label: "Condensation" },
    { label: "Rain falls on the high hills" },
    { label: "Rivers" },
  ],
  loops: true,
};

describe("a diagram", () => {
  // Each step's box and its label's lines, read from the SVG.
  const steps = (svg: Element) =>
    [...svg.querySelectorAll(".visual-step")].map((step) => ({
      label: texts(step, ".visual-step-label tspan").join(" "),
      note: texts(step, ".visual-step-note tspan").join(" "),
      lines: step.querySelectorAll(".visual-step-label tspan").length,
      y: Number(step.querySelector("rect")?.getAttribute("y")),
    }));

  it("draws a box per step in order, with its note, and an arrow between each two", () => {
    const svg = parsed(renderVisual({ ...waterCycle, loops: false }, [], "en")).querySelector("svg")!;

    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Water goes round from the sea to the sky and back.");
    expect(steps(svg).map(({ label }) => label)).toEqual([
      "Evaporation",
      "Condensation",
      "Rain falls on the high hills",
      "Rivers",
    ]);
    expect(steps(svg)[0]!.note).toBe("The sun warms the sea");
    expect(svg.querySelectorAll(".visual-arrow")).toHaveLength(3);
    expect(svg.querySelector(".visual-loop")).toBeNull();
  });

  it("loops back from the last step to the first when it is a cycle", () => {
    const svg = parsed(renderVisual(waterCycle, [], "en")).querySelector("svg")!;

    expect(svg.querySelectorAll(".visual-arrow")).toHaveLength(4);
    expect(svg.querySelectorAll(".visual-arrow.visual-loop")).toHaveLength(1);
  });

  it("wraps a long label over lines inside its box", () => {
    const svg = parsed(renderVisual(waterCycle, [], "en")).querySelector("svg")!;

    expect(steps(svg)[2]!.lines).toBeGreaterThan(1);
    expect(steps(svg)[0]!.lines).toBe(1);
  });

  it("puts four steps in a row, and more in two rows, so it stays legible when narrow", () => {
    const rows = (count: number) => {
      const diagram: Visual = {
        ...waterCycle,
        steps: Array.from({ length: count }, (_, at) => ({ label: `Step ${at}` })),
      };
      return new Set(steps(parsed(renderVisual(diagram, [], "en")).querySelector("svg")!).map(({ y }) => y)).size;
    };

    expect(rows(4)).toBe(1);
    expect(rows(5)).toBe(2);
    expect(rows(8)).toBe(2);
    for (const count of [5, 6, 7, 8]) {
      const diagram: Visual = {
        ...waterCycle,
        steps: Array.from({ length: count }, (_, at) => ({ label: `Step ${at}` })),
      };
      expect(parsed(renderVisual(diagram, [], "en")).querySelectorAll(".visual-arrow")).toHaveLength(count);
    }
  });

  it("wraps Chinese labels, which have no spaces, character by character", () => {
    const diagram: Visual = {
      ...waterCycle,
      summary: "水从海洋到天空再回来。",
      steps: [{ label: "海水受热蒸发成为水蒸气上升" }, { label: "凝结" }],
    };
    const svg = parsed(renderVisual(diagram, [], "zh")).querySelector("svg")!;

    const [first] = steps(svg);
    expect(first!.lines).toBeGreaterThan(1);
    expect(texts(svg, ".visual-step:first-child .visual-step-label tspan").join("")).toBe("海水受热蒸发成为水蒸气上升");
  });

  it("has no fold-out numbers", () => {
    expect(parsed(renderVisual(waterCycle, [], "en")).querySelector("details")).toBeNull();
  });
});

describe("every kind", () => {
  const workedOut: Visual = { ...interestTable, workedOutFrom: "$A = P(1 + r)^t$, P = £1,000, r = 5%" };

  it("says what its numbers were worked out from, under its summary", () => {
    const note = parsed(renderVisual(workedOut, [], "en")).querySelector("figcaption .visual-worked-out");

    expect(note?.textContent).toMatch(/^Worked out from: .*, P = £1,000, r = 5%$/);
    expect(note?.querySelector(".katex")).not.toBeNull();
  });

  it("says it in Chinese, keeping Claude's words as written", () => {
    const visual = parsed(renderVisual({ ...workedOut, summary: "复利超过了单利。" }, [], "zh"));

    expect(visual.querySelector(".visual-summary")?.textContent).toBe("复利超过了单利。");
    expect(visual.querySelector(".visual-worked-out")?.textContent).toMatch(/^计算依据：.*, P = £1,000, r = 5%$/);
  });

  it.each([interestTable, growthChart, rainChart, waterCycle])("never carries a script ($kind)", (visual) => {
    const hostile = `<script>alert(1)</script><img src=x onerror="x()">"`;
    const html = renderVisual(
      JSON.parse(
        JSON.stringify(visual).replaceAll(/"(Kind|Years|Season|Leeds|Rivers|Simple)"/g, JSON.stringify(hostile)),
      ),
      [],
      "en",
    );
    const withHostileSummary = renderVisual({ ...visual, summary: hostile }, [], "en");

    for (const output of [html, withHostileSummary]) {
      expect(output).not.toMatch(/<script|<img/i);
      const elements = [...parsed(output).querySelectorAll("*")];
      expect(elements.filter((element) => /^(script|img|foreignObject)$/i.test(element.tagName))).toEqual([]);
      expect(
        elements.flatMap((element) => element.getAttributeNames().filter((name) => name.startsWith("on"))),
      ).toEqual([]);
    }
    expect(html).toContain("&lt;script&gt;");
  });

  it("has no note when its numbers are quoted", () => {
    expect(parsed(renderVisual(interestTable, [], "en")).querySelector(".visual-worked-out")).toBeNull();
  });
});
