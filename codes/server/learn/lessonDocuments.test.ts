import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { LearnProgress, Lesson, Session, SourceLocation, Visual } from "../../shared/schemas";
import { citationLink, renderLearnFiles, renderLessonPage } from "./lessonDocuments";

const sha256 = "a".repeat(64);

const session: Session = {
  id: "Water cycle",
  title: "Water <cycle> & rain",
  createdAt: "2026-10-25T10:00:00.000Z",
  updatedAt: "2026-10-25T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "",
  files: [
    { name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256 },
    {
      name: "Rain deck.pptx",
      type: "pptx",
      path: "docs/Rain deck.pptx",
      sha256,
      extractedPath: "docs/extracted/Rain deck.pptx.md",
      pdfExportPath: "docs/extracted/Rain deck.pptx.pdf",
    },
    {
      name: "levels.xlsx",
      type: "xlsx",
      path: "docs/levels.xlsx",
      sha256,
      extractedPath: "docs/extracted/levels.xlsx.md",
    },
    { name: "page.html", type: "html", path: "docs/page.html", sha256, extractedPath: "docs/extracted/page.html.md" },
    { name: "notes.txt", type: "txt", path: "docs/notes.txt", sha256 },
  ],
  ideas: [
    { id: "i1", title: "Evaporation", description: "", sources: [] },
    { id: "i2", title: "Clouds", description: "", sources: [] },
  ],
  glossary: [{ term: "vapour", definition: "Water as a gas, $H_2O$." }],
  notes: [],
};

const lesson = (number: number, ideaId: string, fields: Partial<Lesson["content"]> = {}): Lesson => ({
  number,
  kind: "idea",
  ideaIds: [ideaId],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: `000${number}-lesson-${ideaId}.html`,
  content: {
    title: "Why water rises",
    whyItMatters: "Your class needs it.",
    sections: [
      {
        heading: "The sun",
        text: "Warm water turns into vapour.\n\n$$R = V / t$$",
        sources: [{ file: "water.pdf", page: 2 }],
      },
    ],
    example: { text: "A sunny day.", source: { file: "Rain deck.pptx", slide: 3 } },
    recap: ["The sun warms water."],
    buildsOnIdeaIds: [],
    referenceEntries: [],
    ...fields,
  },
  quiz: [
    {
      question: "What lifts water?",
      kind: "single",
      choices: ["Wind", "The sun's heat", "Cold air"],
      correctIndexes: [1],
      explanation: "Heat makes **vapour**.",
      chosenIndexes: [0],
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Sun warms sea", "Rain falls up", "Steam goes up"],
      correctIndexes: [0, 2],
      explanation: "Both happen.",
    },
  ],
});

const learnWith = (lessons: Lesson[]): LearnProgress => ({ stage: "active", lessons, sideQuestions: [] });

describe("a saved Lesson page", () => {
  const first = lesson(1, "i1");
  const page = renderLessonPage(session, learnWith([first]), first, "en");

  it("is a whole page with no script, linking only its shared stylesheet", () => {
    expect(page.startsWith("<!doctype html>\n")).toBe(true);
    expect(page).toContain('<link rel="stylesheet" href="../assets/lesson.css">');
    expect(page).toContain("<title>Why water rises · Water &lt;cycle&gt; &amp; rain</title>");
    expect(page).not.toMatch(/<script|\son\w+=/i);
  });

  it("shows maths as MathML alone, with no KaTeX styles needed", () => {
    expect(page).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">');
    expect(page).not.toContain("katex-html");
  });

  it("marks a glossary term's first use with its definition", () => {
    expect(page).toContain('<abbr class="glossary-term" tabindex="0">vapour<span class="glossary-tip" role="tooltip">');
  });

  it("folds each Quiz answer under Show answer, naming the correct choices, and keeps no learner answer", () => {
    expect(page).toContain(
      '<details><summary>Show answer</summary><p class="answer"><strong>The sun&#39;s heat</strong></p>',
    );
    expect(page).toContain('<p class="answer"><strong>Sun warms sea</strong>; <strong>Steam goes up</strong></p>');
    expect(page).toContain("Which are true? (select all that apply)");
    expect(page).not.toContain("chosen");
  });

  it("links the Lessons it builds on by their pages", () => {
    const second = lesson(2, "i2", { buildsOnIdeaIds: ["i1", "i9"] });

    const built = renderLessonPage(session, learnWith([first, second]), second, "en");

    expect(built).toContain('<p class="builds-on">Builds on: <a href="0001-lesson-i1.html">Evaporation</a></p>');
  });
});

describe("a saved page in Chinese", () => {
  const first = lesson(1, "i1");
  const review: Lesson = {
    ...lesson(2, "i1", {
      title: "Up and back down",
      buildsOnIdeaIds: ["i1"],
      sections: [
        { heading: "Round trip", text: "Up, then down.", sources: [], ideaIds: ["i1", "i2"], addedFromQuestion: true },
      ],
    }),
    kind: "review",
    ideaIds: ["i1", "i2"],
    fileName: "0002-review.html",
  };
  const files = renderLearnFiles(session, learnWith([first, review]), "zh");

  it("has the Learn screen's headings, the added mark, Chinese citations and the Review lesson's heading on its sheet", () => {
    const page = files.get("lessons/0002-review.html") ?? "";

    expect(page).toContain('<html lang="zh-CN">');
    expect(page).toContain('<p class="builds-on">基于：<a href="0001-lesson-i1.html">Evaporation</a></p>');
    expect(page).toContain('<h2>Round trip <span class="added">✚ 根据你的提问补充</span></h2>');
    expect(page).toContain('<p class="connects">关联：Evaporation、Clouds</p>');
    expect(page).toContain(
      '<a href="../../docs/extracted/Rain%20deck.pptx.pdf#page=3">📄 Rain deck，第 3 张幻灯片</a>',
    );
    expect(page).toContain(
      '<p class="sheets">参考：<a href="../reference/key-ideas.html">关键概念一览</a> · <a href="../reference/how-it-all-fits.html">各部分如何联系在一起</a></p>',
    );
    expect(files.get("reference/how-it-all-fits.html")).toContain(
      '<h2><a href="../lessons/0002-review.html">复习课 1：Up and back down</a></h2>',
    );
  });
});

describe("a Visual on a saved Lesson page", () => {
  const table: Visual = {
    kind: "table",
    columns: ["Years", "Rate"],
    rows: [
      ["1", "$r = 5\\%$"],
      ["10", "vapour"],
    ],
    summary: "The rate stays the same.",
    sources: [{ file: "levels.xlsx", sheet: "2026" }],
  };
  const chart: Visual = {
    kind: "chart",
    chartKind: "line",
    xLabel: "Year",
    yLabel: "Amount (£)",
    xValues: [0, 10],
    series: [
      { name: "Simple", values: [1000, 1500] },
      { name: "Compound", values: [1000, 1628.89] },
    ],
    summary: "Compound interest pulls ahead.",
    sources: [{ file: "water.pdf", page: 4 }],
    workedOutFrom: "$A = P(1 + r)^t$",
  };
  const diagram: Visual = {
    kind: "diagram",
    steps: [{ label: "Evaporation" }, { label: "Condensation" }, { label: "Rain" }],
    loops: true,
    summary: "Water goes round.",
    sources: [{ file: "notes.txt" }],
  };
  const withVisuals = lesson(1, "i1", {
    sections: [
      { heading: "The table", text: "Rates.", sources: [{ file: "water.pdf", page: 2 }], visual: table },
      { heading: "The cycle", text: "Round it goes.", sources: [], visual: diagram },
    ],
    example: { text: "Ten years on.", source: { file: "Rain deck.pptx", slide: 3 }, visual: chart },
  });

  it("follows its section's text and citations, with its own citations under it", () => {
    const page = renderLessonPage(session, learnWith([withVisuals]), withVisuals, "en");

    expect(page).toContain(
      '<p>Rates.</p><p class="sources"><a href="../../docs/water.pdf#page=2">📄 water, p.2</a></p><figure class="visual visual-table">',
    );
    expect(page).toContain(
      '<p class="visual-summary">The rate stays the same.</p></figcaption></figure><p class="sources"><a href="../../docs/extracted/levels.xlsx.md">📄 levels, sheet 2026</a></p></section>',
    );
  });

  it("draws each kind with no script, its maths as MathML and glossary terms in its cells", () => {
    const page = renderLessonPage(session, learnWith([withVisuals]), withVisuals, "en");

    expect(page).toContain('<th scope="col">Years</th>');
    expect(page).toContain(
      '<td><span class="katex"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>r</mi>',
    );
    expect(page).toContain('<td><abbr class="glossary-term" tabindex="0">vapour<span class="glossary-tip"');
    expect(page).toMatch(
      /<figure class="visual visual-diagram"><svg class="visual-drawing" [^>]*role="img" aria-label="Water goes round."/,
    );
    expect(page).toContain('class="visual-arrow visual-loop"');
    expect(page).toContain('<p class="sources"><a href="../../docs/notes.txt">📄 notes</a></p></section>');
    expect(page).toMatch(
      /<figure class="visual visual-chart"><svg class="visual-drawing" [^>]*role="img" aria-label="Compound interest pulls ahead."/,
    );
    expect(page).toContain('<details class="visual-numbers"><summary>Show the numbers</summary>');
    expect(page).toContain('<td class="number">1,628.89</td>');
    expect(page).toMatch(
      /<p class="visual-worked-out">Worked out from: <span class="katex"><math xmlns="http:\/\/www.w3.org\/1998\/Math\/MathML">/,
    );
    expect(page).toContain(
      '</figure><p class="sources"><a href="../../docs/water.pdf#page=4">📄 water, p.4</a></p></section>',
    );
    expect(page).not.toContain("katex-html");
    expect(page).not.toMatch(/<script|\son\w+=/i);
  });

  it("has its fixed text and citations in Chinese, and its own words and numbers as given", () => {
    const page = renderLessonPage(session, learnWith([withVisuals]), withVisuals, "zh");

    expect(page).toContain("<summary>显示数据</summary>");
    expect(page).toContain('<p class="visual-worked-out">计算依据：');
    expect(page).toContain('<a href="../../docs/water.pdf#page=4">📄 water，第 4 页</a>');
    expect(page).toContain('<td class="number">1,628.89</td>');
  });

  it("leaves a Lesson with no Visual as it was", () => {
    const page = renderLessonPage(session, learnWith([lesson(1, "i1")]), lesson(1, "i1"), "en");

    expect(page).not.toContain("visual");
  });

  it("is styled by the saved pages' stylesheet, which scrolls wide tables, scales drawings and prints them", () => {
    const css = renderLearnFiles(session, learnWith([]), "en").get("assets/lesson.css") ?? "";

    expect(css).toMatch(/\.visual-scroll \{\s*overflow-x: auto;/);
    expect(css).toMatch(/\.visual-drawing \{[^}]*width: 100%;[^}]*height: auto;/);
    expect(css).toMatch(/@media print \{[\s\S]*\.visual \{\s*break-inside: avoid;/);
  });

  it("colours a Visual's series as the app does, in the light and the dark theme", () => {
    const savedCss = renderLearnFiles(session, learnWith([]), "en").get("assets/lesson.css") ?? "";
    const appCss = readFileSync(join(import.meta.dirname, "..", "..", "web", "src", "styles.css"), "utf8");
    // Each `--visual-N: value` in the order written: the light theme's, then the dark theme's.
    const seriesColours = (css: string) =>
      [...css.matchAll(/(--visual-\d+):\s*([^;]+);/g)].map(([, name, value]) => `${name}: ${value}`);

    expect(seriesColours(savedCss)).toHaveLength(6);
    expect(seriesColours(savedCss)).toEqual(seriesColours(appCss));
  });
});

describe("a citation on a saved page", () => {
  it.each<[string, SourceLocation, string]>([
    ["a PDF, at its page", { file: "water.pdf", page: 2 }, '<a href="../../docs/water.pdf#page=2">📄 water, p.2</a>'],
    [
      "a deck, at its slide in the PDF export",
      { file: "Rain deck.pptx", slide: 3 },
      '<a href="../../docs/extracted/Rain%20deck.pptx.pdf#page=3">📄 Rain deck, slide 3</a>',
    ],
    [
      "a spreadsheet, as its extracted text",
      { file: "levels.xlsx", sheet: "2026" },
      '<a href="../../docs/extracted/levels.xlsx.md">📄 levels, sheet 2026</a>',
    ],
    [
      "an HTML document, as its extracted text, never the page itself",
      { file: "page.html", heading: "Rain" },
      '<a href="../../docs/extracted/page.html.md">📄 page, § Rain</a>',
    ],
    ["a text file, as itself", { file: "notes.txt" }, '<a href="../../docs/notes.txt">📄 notes</a>'],
    [
      "a Document the Session doesn't have, as no link",
      { file: "gone.pdf", page: 1 },
      '<span class="citation">📄 gone, p.1</span>',
    ],
  ])("links %s", (_case, location, html) => {
    expect(citationLink(session, location, "en")).toBe(html);
  });
});

describe("Learn's saved files", () => {
  it("are a page per Lesson, the Key ideas sheet once there is an idea Lesson, and the shared stylesheet", () => {
    const files = renderLearnFiles(session, learnWith([lesson(1, "i1"), lesson(2, "i2")]), "en");

    expect([...files.keys()]).toEqual([
      "assets/lesson.css",
      "lessons/0001-lesson-i1.html",
      "lessons/0002-lesson-i2.html",
      "reference/key-ideas.html",
    ]);
    expect(files.get("assets/lesson.css")).toContain(".glossary-term:hover .glossary-tip");
  });

  it("are only the stylesheet before any Lesson", () => {
    expect([...renderLearnFiles(session, learnWith([]), "en").keys()]).toEqual(["assets/lesson.css"]);
  });

  it("add How it all fits together once there is a Review lesson", () => {
    const review: Lesson = { ...lesson(3, "i1"), kind: "review", ideaIds: ["i1", "i2"], fileName: "0003-review.html" };

    const files = renderLearnFiles(session, learnWith([lesson(1, "i1"), lesson(2, "i2"), review]), "en");

    expect([...files.keys()]).toContain("reference/how-it-all-fits.html");
  });
});

describe("the reference sheets", () => {
  const withEntries = (number: number, ideaId: string, entries: { label: string; text: string }[]) =>
    lesson(number, ideaId, { referenceEntries: entries });
  const learn = learnWith([
    // Written second-idea first: the sheet still follows Briefing order.
    withEntries(1, "i2", [{ label: "Cloud", text: "Droplets of water in the sky." }]),
    withEntries(2, "i1", [
      { label: "Rate", text: "$R = V / t$" },
      { label: "vapour", text: "Water as a gas." },
    ]),
  ]);
  const files = renderLearnFiles(session, learn, "en");

  it("put each idea's entries under a link to its Lesson, in Briefing order, ready to print", () => {
    const sheet = files.get("reference/key-ideas.html") ?? "";

    expect(sheet).toContain("<title>Key ideas at a glance · Water &lt;cycle&gt; &amp; rain</title>");
    expect(sheet).toContain('<link rel="stylesheet" href="../assets/lesson.css">');
    expect(sheet).toContain('<main class="sheet">');
    expect(sheet.indexOf("Evaporation")).toBeLessThan(sheet.indexOf("Clouds"));
    expect(sheet).toContain('<h2><a href="../lessons/0002-lesson-i1.html">Evaporation</a></h2><dl><dt>Rate</dt>');
    expect(sheet).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML">');
    expect(sheet).not.toMatch(/<script|\son\w+=/i);
  });

  it("are linked from every Lesson page", () => {
    expect(files.get("lessons/0001-lesson-i2.html")).toContain(
      '<p class="sheets">Reference: <a href="../reference/key-ideas.html">Key ideas at a glance</a></p>',
    );
  });

  it("put each Review lesson's entries under a link to it, for How it all fits together", () => {
    const review: Lesson = {
      ...withEntries(3, "i1", [{ label: "Sun and clouds", text: "Evaporation feeds the clouds." }]),
      kind: "review",
      ideaIds: ["i1", "i2"],
      fileName: "0003-review.html",
      content: {
        ...lesson(3, "i1").content,
        title: "Up and back down",
        referenceEntries: [{ label: "Sun and clouds", text: "Evaporation feeds the clouds." }],
      },
    };

    const sheet = renderLearnFiles(session, learnWith([...learn.lessons, review]), "en").get(
      "reference/how-it-all-fits.html",
    );

    expect(sheet).toContain("<h1>How it all fits together</h1>");
    expect(sheet).toContain(
      '<h2><a href="../lessons/0003-review.html">Review lesson 1: Up and back down</a></h2><dl><dt>Sun and clouds</dt>',
    );
  });
});
