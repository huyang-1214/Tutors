// The Visual renderer (ADR 0007), pure: a Visual as an HTML string, for the app's LessonView and the saved Lesson pages
// alike. A table is an HTML table whose cells go through the safe renderer; a chart is an inline SVG with a fold-out
// table of its numbers; every Visual has its summary under it, and the note saying how its numbers were worked out. The
// SVGs are hand-drawn in a fixed coordinate space (`viewBox`), so they scale to the width they're given. They run no
// script, and draw in `currentColor`: a series' colour is the stylesheet's (`.visual-s1`…), and with none, or on paper,
// series still differ by dash pattern and marker, bars by fill pattern.
import { escapeHtml, plainText, renderMarkup, type MarkupOptions } from "./lessonMarkup";
import type { GlossaryTerm, Language, Visual } from "./schemas";
import { stringsFor } from "./strings";
import { isNumericCell } from "./visualChecks";

export type VisualOptions = Pick<MarkupOptions, "maths">;

type Chart = Extract<Visual, { kind: "chart" }>;
type VisualStrings = ReturnType<typeof stringsFor>["learn"]["visual"];

// `maths` as the safe renderer's: KaTeX's HTML in the app, MathML on the saved pages. The fixed text is in `language`;
// Claude's words and every number stay as written.
export function renderVisual(
  visual: Visual,
  glossary: readonly GlossaryTerm[],
  language: Language,
  { maths = "html" }: VisualOptions = {},
): string {
  const strings = stringsFor(language).learn.visual;
  const inline = (text: string) => renderMarkup(text, glossary, { maths });
  const drawing =
    visual.kind === "table"
      ? table(visual.columns, visual.rows, inline)
      : visual.kind === "chart"
        ? chart(visual, strings)
        : diagram(visual);
  const workedOut =
    visual.workedOutFrom === undefined
      ? ""
      : `<p class="visual-worked-out">${escapeHtml(strings.workedOutFrom)}${inline(visual.workedOutFrom)}</p>`;
  return (
    `<figure class="visual visual-${visual.kind}">${drawing}` +
    `<figcaption><p class="visual-summary">${inline(visual.summary)}</p>${workedOut}</figcaption></figure>`
  );
}

// A header row and the rows under it. Numbers are right-aligned.
function table(columns: readonly string[], rows: readonly (readonly string[])[], cell: (text: string) => string) {
  return scrollingTable(
    columns.map((column) => `<th scope="col">${cell(column)}</th>`),
    rows.map(
      (row) =>
        `<tr>${row.map((text) => `<td${isNumericCell(text) ? ' class="number"' : ""}>${cell(text)}</td>`).join("")}</tr>`,
    ),
  );
}

// A table, given its header cells and its rows as HTML, in a wrapper that scrolls sideways when the table is wider
// than the Lesson.
function scrollingTable(headCells: readonly string[], rows: readonly string[]): string {
  return (
    `<div class="visual-scroll"><table><thead><tr>${headCells.join("")}</tr></thead>` +
    `<tbody>${rows.join("")}</tbody></table></div>`
  );
}

// The drawing's coordinate space: a fixed width, its height as the content needs.
const width = 640;
const fontSize = 12;
const plotHeight = 220;

// Each series' look, by its index: a line's dash pattern and marker.
const lineAttributes = 'fill="none" stroke="currentColor" stroke-width="2"';
const dashes = [undefined, "8 4", "2 3", "10 3 2 3"];
type Marker = (x: number, y: number) => string;
const markers: Marker[] = [
  (x, y) => `<circle class="visual-marker" cx="${x}" cy="${y}" r="3.5"/>`,
  (x, y) => `<rect class="visual-marker" x="${round(x - 3.5)}" y="${round(y - 3.5)}" width="7" height="7"/>`,
  (x, y) =>
    `<path class="visual-marker" d="M${x},${round(y - 4.5)}L${round(x + 4.5)},${round(y + 3.5)}H${round(x - 4.5)}Z"/>`,
  (x, y) =>
    `<path class="visual-marker" d="M${x},${round(y - 5)}L${round(x + 5)},${y}L${x},${round(y + 5)}L${round(x - 5)},${y}Z"/>`,
];

// A line or bar chart: the y axis's label above it, its ticks at round numbers with light grid lines, the x values
// under the plot and the x axis's label under them; a legend when there is more than one series; then its numbers.
function chart(visual: Chart, strings: VisualStrings): string {
  const values = visual.series.flatMap(({ values }) => values);
  const yTicks = niceTicks(values, visual.chartKind === "bar");
  const yTickLabels = yTicks.values.map((value) => formatNumber(value, yTicks.decimals));

  const left = Math.ceil(Math.max(...yTickLabels.map((label) => textWidth(label))) + 12);
  const right = 16;
  const top = 32;
  const plotWidth = width - left - right;
  const xTickLines = xLabelLines(visual.xValues, plotWidth);
  const xLabelsAt = top + plotHeight + 18;
  const height = xLabelsAt + Math.max(1, ...xTickLines.map((lines) => lines.length)) * 16 + 18;

  const [low, high] = [yTicks.values[0]!, yTicks.values.at(-1)!];
  const y = (value: number) => round(top + plotHeight - ((value - low) / (high - low)) * plotHeight);
  const x = xPositions(visual, left, plotWidth);

  const grid = yTicks.values
    .map(
      (value, index) =>
        `<line class="visual-grid" stroke="currentColor" x1="${left}" x2="${left + plotWidth}" y1="${y(value)}" y2="${y(value)}"/>` +
        `<text class="visual-y-tick" x="${left - 6}" y="${y(value) + 4}" text-anchor="end">${yTickLabels[index]}</text>`,
    )
    .join("");
  const xTicks = xTickLines
    .map((lines, index) =>
      lines.length === 0
        ? ""
        : `<text class="visual-x-tick" text-anchor="middle">${lines.map((line, at) => `<tspan x="${x(index)}" y="${xLabelsAt + at * 16}">${escapeHtml(line)}</tspan>`).join("")}</text>`,
    )
    .join("");
  const axes =
    `<path class="visual-axis" fill="none" stroke="currentColor" d="M${left},${top}V${top + plotHeight}H${left + plotWidth}"/>` +
    `<text class="visual-axis-label" x="${left + plotWidth / 2}" y="${height - 6}" text-anchor="middle">${escapeHtml(visual.xLabel)}</text>` +
    `<text class="visual-axis-label" x="4" y="${top - 14}">${escapeHtml(visual.yLabel)}</text>`;
  const id = `visual-${hashOf(JSON.stringify(visual))}`;
  const fill = (index: number) => (index === 0 ? "currentColor" : `url(#${id}-p${index + 1})`);
  const drawn = visual.series.map(({ values }, index) => {
    const at = values.slice(0, visual.xValues.length);
    if (visual.chartKind === "bar") {
      // Grouped: the series side by side in 80% of each x value's band, each bar from zero to its value.
      const group = (plotWidth / visual.xValues.length) * 0.8;
      const barWidth = group / visual.series.length;
      return at
        .map((value, point) => {
          const [from, to] = [y(0), y(value)];
          return `<rect class="visual-bar" x="${round(x(point) - group / 2 + index * barWidth)}" y="${Math.min(from, to)}" width="${round(barWidth)}" height="${round(Math.abs(to - from))}" fill="${fill(index)}" stroke="currentColor"/>`;
        })
        .join("");
    }
    const points = at.map((value, point) => [x(point), y(value)] as const);
    const line = `<path class="visual-line" ${lineAttributes} d="${points.map(([px, py], point) => `${point === 0 ? "M" : "L"}${px},${py}`).join("")}"${dashAttribute(index)}/>`;
    return line + points.map(([px, py]) => markerOf(index)(px, py)).join("");
  });
  const series = drawn.map((shapes, index) => `<g class="visual-series ${seriesClass(index)}">${shapes}</g>`).join("");
  const defs = visual.chartKind === "bar" ? `<defs>${patterns(id, visual.series.length)}</defs>` : "";

  const svg =
    `<svg class="visual-drawing" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel(visual)}" ` +
    `fill="currentColor" font-size="${fontSize}">${defs}${grid}${axes}${xTicks}${series}</svg>`;
  return svg + legend(visual, fill) + numbers(visual, strings);
}

// The fills of the bars after the first series' solid ones, which still tell the series apart on paper: hatching,
// dots, cross-hatching. Their ids start with the chart's own, so two charts on one page never share one.
function patterns(id: string, count: number): string {
  const drawings = [
    `<path d="M-1,1L1,-1M0,6L6,0M5,7L7,5" stroke="currentColor" stroke-width="1.5"/>`,
    `<circle cx="3" cy="3" r="1.4"/>`,
    `<path d="M0,0L6,6M6,0L0,6" stroke="currentColor"/>`,
  ];
  return drawings
    .slice(0, count - 1)
    .map(
      (drawing, index) =>
        `<pattern id="${id}-p${index + 2}" class="${seriesClass(index + 1)}" patternUnits="userSpaceOnUse" width="6" height="6">${drawing}</pattern>`,
    )
    .join("");
}

// Each series' name by a sample of its line and marker, or its bar's fill; only when there are several.
function legend(visual: Chart, fill: (index: number) => string): string {
  if (visual.series.length < 2) return "";
  const items = visual.series.map(({ name }, index) => {
    const sample =
      visual.chartKind === "bar"
        ? `<rect class="visual-bar" x="1" y="1" width="20" height="10" fill="${fill(index)}" stroke="currentColor"/>`
        : `<path class="visual-line" ${lineAttributes} d="M1,6H27"${dashAttribute(index)}/>${markerOf(index)(14, 6)}`;
    return (
      `<li><svg class="visual-key" viewBox="0 0 28 12" width="28" height="12" aria-hidden="true" fill="currentColor">` +
      `<g class="${seriesClass(index)}">${sample}</g></svg>${escapeHtml(name)}</li>`
    );
  });
  return `<ul class="visual-legend">${items.join("")}</ul>`;
}

// The chart's exact numbers, folded away: a row per x value, a column per series.
function numbers(visual: Chart, strings: VisualStrings): string {
  const head = [visual.xLabel, ...visual.series.map(({ name }) => name)].map(
    (label) => `<th scope="col">${escapeHtml(label)}</th>`,
  );
  const body = visual.xValues.map(
    (xValue, at) =>
      `<tr><th scope="row">${escapeHtml(String(xValue))}</th>` +
      visual.series
        .map(({ values }) => {
          const value = values[at];
          return `<td class="number">${value === undefined ? "" : formatNumber(value)}</td>`;
        })
        .join("") +
      "</tr>",
  );
  return (
    `<details class="visual-numbers"><summary>${escapeHtml(strings.showTheNumbers)}</summary>` +
    `${scrollingTable(head, body)}</details>`
  );
}

// Where each x value sits across the plot: a bar chart's at the middle of its band; a line chart's spaced by value when
// they are all numbers, else evenly from end to end.
function xPositions(visual: Chart, left: number, plotWidth: number): (index: number) => number {
  const count = visual.xValues.length;
  if (visual.chartKind === "bar") return (index) => round(left + ((index + 0.5) / count) * plotWidth);
  const numeric = visual.xValues.every((value) => typeof value === "number");
  if (numeric && count > 1) {
    const xs = visual.xValues as number[];
    const [low, high] = [Math.min(...xs), Math.max(...xs)];
    if (high > low) return (index) => round(left + ((xs[index]! - low) / (high - low)) * plotWidth);
  }
  return (index) => round(left + (count === 1 ? plotWidth / 2 : (index / (count - 1)) * plotWidth));
}

// Each x value's label as the lines it is drawn in, or none when it is left out. Words wrap within the space each
// value has, up to three lines; when that isn't enough (numbers don't wrap, and many points leave little space), only
// every few labels are shown, on one line, so none overlap. "Show the numbers" has them all.
function xLabelLines(xValues: Chart["xValues"], plotWidth: number): string[][] {
  const labels = xValues.map(String);
  const space = plotWidth / labels.length - 6;
  const wrapped = labels.map((label) => wrapText(label, space, fontSize));
  if (wrapped.every((lines) => lines.length <= 3 && lines.every((line) => textWidth(line) <= space))) return wrapped;
  const widest = Math.max(...labels.map((label) => textWidth(label))) + 8;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(plotWidth / widest))));
  return labels.map((label, index) => (index % every === 0 ? [label] : []));
}

// Round-numbered ticks (a step of 1, 2, 2.5 or 5 times a power of ten) from below the lowest value to above the highest,
// always taking in zero for bars, which start there, and for lines when the values are all one side of it and the
// nearer end is no further from it than half the other.
function niceTicks(values: readonly number[], fromZero: boolean): { values: number[]; decimals: number } {
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (fromZero || (low >= 0 && low <= high / 2)) low = Math.min(0, low);
  if (fromZero || (high <= 0 && high >= low / 2)) high = Math.max(0, high);
  if (low === high) [low, high] = [Math.min(0, low), Math.max(0, high) || 1];
  const rough = (high - low) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const nice = [1, 2, 2.5, 5, 10].reduce((best, step) =>
    Math.abs(step * power - rough) < Math.abs(best * power - rough) ? step : best,
  );
  const step = Number((nice * power).toPrecision(12));
  const decimals = (String(step).split(".")[1] ?? "").length;
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  return {
    values: Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toFixed(decimals))),
    decimals,
  };
}

// A number as the app shows it in every Language: grouped in thousands with commas, never in exponent form.
function formatNumber(value: number, decimals?: number): string {
  return value.toLocaleString(
    "en-US",
    decimals === undefined
      ? { maximumFractionDigits: 20 }
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals },
  );
}

// A Han or full-width character: drawn a full em wide, and a line may break before it.
const wideCharacters = "\\p{Script=Han}\\u3000-\\u30ff\\uff00-\\uffef";
const wide = new RegExp(`[${wideCharacters}]`, "u");

// About how wide a text is drawn: a wide character takes a full em, anything else a little over half.
function textWidth(text: string, size = fontSize): number {
  return [...text].reduce((sum, character) => sum + (wide.test(character) ? size : size * 0.6), 0);
}

function seriesClass(index: number): string {
  return `visual-s${index + 1}`;
}

function dashAttribute(index: number): string {
  const dash = dashes[index];
  return dash === undefined ? "" : ` stroke-dasharray="${dash}"`;
}

function markerOf(index: number): Marker {
  return markers[index % markers.length]!;
}

const stepLabelSize = 13;
const stepNoteSize = 11;
const labelLine = stepLabelSize + 4;
const noteLine = stepNoteSize + 4;
const stepsPerRow = 4;

// A chain of boxes joined by arrows: up to four in a row, more in two rows, the second running back right to left
// under the first, so the chain snakes and a cycle's way back to its first step is short. With `loops`, an arrow takes
// the last step back to the first. Labels and notes wrap inside the boxes, which are all one size.
function diagram(visual: Extract<Visual, { kind: "diagram" }>): string {
  const count = visual.steps.length;
  const perRow = count <= stepsPerRow ? count : Math.ceil(count / 2);
  const gap = 36;
  const rowGap = 44;
  const boxWidth = Math.min(180, (width - 48 - (perRow - 1) * gap) / perRow);
  const textWidthInBox = boxWidth - 16;
  const texts = visual.steps.map(({ label, note }) => ({
    label: wrapText(label, textWidthInBox, stepLabelSize),
    note: note === undefined ? [] : wrapText(note, textWidthInBox, stepNoteSize),
  }));
  // A step's lines, label and note, with the padding around them.
  const textHeight = ({ label, note }: { label: string[]; note: string[] }) =>
    20 + label.length * labelLine + (note.length === 0 ? 0 : 4 + note.length * noteLine);
  const boxHeight = Math.max(...texts.map(textHeight));
  const left = (width - (perRow * boxWidth + (perRow - 1) * gap)) / 2;
  const top = 12;
  const rows = count <= stepsPerRow ? 1 : 2;
  const height = top + rows * boxHeight + (rows - 1) * rowGap + (visual.loops && rows === 1 ? 34 : 12);

  // Each step's box, by its place in the snake.
  const boxes = visual.steps.map((_, index) => {
    const [row, column] = index < perRow ? [0, index] : [1, perRow - 1 - (index - perRow)];
    const x = round(left + column * (boxWidth + gap));
    const y = round(top + row * (boxHeight + rowGap));
    return {
      x,
      y,
      right: round(x + boxWidth),
      bottom: round(y + boxHeight),
      middle: round(x + boxWidth / 2),
      centre: round(y + boxHeight / 2),
      row,
    };
  });

  const steps = boxes
    .map((box, index) => {
      const { label, note } = texts[index]!;
      const lines = (shown: string[], lineHeight: number, from: number) =>
        shown
          .map(
            (line, at) => `<tspan x="${box.middle}" y="${round(from + at * lineHeight)}">${escapeHtml(line)}</tspan>`,
          )
          .join("");
      // The first line's baseline, the step's text centred in its box.
      const labelTop = box.y + 10 + stepLabelSize + (boxHeight - textHeight(texts[index]!)) / 2;
      return (
        `<g class="visual-step"><rect class="visual-box" x="${box.x}" y="${box.y}" width="${round(boxWidth)}" height="${boxHeight}" rx="6" fill="none" stroke="currentColor"/>` +
        `<text class="visual-step-label" text-anchor="middle" font-size="${stepLabelSize}" font-weight="bold">${lines(label, labelLine, labelTop)}</text>` +
        (note.length === 0
          ? ""
          : `<text class="visual-step-note" text-anchor="middle" font-size="${stepNoteSize}">${lines(note, noteLine, labelTop + label.length * labelLine + 2)}</text>`) +
        "</g>"
      );
    })
    .join("");

  const arrows = boxes.slice(1).map((to, index) => {
    const from = boxes[index]!;
    if (from.row !== to.row)
      return arrow([
        [from.middle, from.bottom],
        [to.middle, to.y],
      ]);
    return from.x < to.x
      ? arrow([
          [from.right, from.centre],
          [to.x, to.centre],
        ])
      : arrow([
          [from.x, from.centre],
          [to.right, to.centre],
        ]);
  });
  if (visual.loops) {
    const [first, last] = [boxes[0]!, boxes.at(-1)!];
    const below = round(last.bottom + 22);
    const points: [number, number][] =
      rows === 1
        ? [
            [last.middle, last.bottom],
            [last.middle, below],
            [first.middle, below],
            [first.middle, first.bottom],
          ]
        : last.x === first.x
          ? [
              [last.middle, last.y],
              [first.middle, first.bottom],
            ]
          : [
              [last.x, last.centre],
              [first.middle, last.centre],
              [first.middle, first.bottom],
            ];
    arrows.push(arrow(points, "visual-loop"));
  }

  return (
    `<svg class="visual-drawing" viewBox="0 0 ${width} ${round(height)}" role="img" aria-label="${ariaLabel(visual)}" ` +
    `fill="currentColor" font-size="${fontSize}"><g class="visual-steps">${steps}</g>${arrows.join("")}</svg>`
  );
}

// A line through the points, with an arrowhead at the last.
function arrow(points: readonly (readonly [number, number])[], extraClass?: string): string {
  const [x1, y1] = points.at(-2)!;
  const [x2, y2] = points.at(-1)!;
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  const [bx, by] = [x2 - ux * 8, y2 - uy * 8];
  const head = `M${x2},${y2}L${round(bx - uy * 4)},${round(by + ux * 4)}L${round(bx + uy * 4)},${round(by - ux * 4)}Z`;
  const line = points.map(([x, y], at) => `${at === 0 ? "M" : "L"}${x},${y}`).join("");
  return (
    `<g class="visual-arrow${extraClass === undefined ? "" : ` ${extraClass}`}">` +
    `<path d="${line}" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="${head}"/></g>`
  );
}

// A text broken into lines no wider than `maxWidth`, between words, or between any two Han characters, since Chinese
// has no spaces. A word wider than a line has a line of its own.
function wrapText(text: string, maxWidth: number, size: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const [, space, token] of text
    .trim()
    .matchAll(new RegExp(`(\\s*)(${wide.source}|[^\\s${wideCharacters}]+)`, "gu"))) {
    const joined = current === "" ? token! : `${current}${space === "" ? "" : " "}${token}`;
    if (current !== "" && textWidth(joined, size) > maxWidth) {
      lines.push(current);
      current = token!;
    } else current = joined;
  }
  return current === "" ? lines : [...lines, current];
}

// A drawing's accessible label: its summary as a screen reader should read it, with no markup.
function ariaLabel(visual: Visual): string {
  return escapeHtml(plainText(visual.summary));
}

// A short, stable name for a text (FNV-1a, in base 36).
function hashOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
