import { describe, expect, it } from "vitest";
import { plainText, renderMarkup } from "./lessonMarkup";

describe("plain text", () => {
  it.each([
    ["maths without its $ signs, its * kept", "Here $a * b = c$ holds.", "Here a * b = c holds."],
    ["emphasis without its marks", "It is **bold** and *slanted*.", "It is bold and slanted."],
    ["dollar amounts as they are", "$5 and $10", "$5 and $10"],
    ["markup characters unescaped", "<b> & 'q'", "<b> & 'q'"],
  ])("gives %s", (_case, text, plain) => {
    expect(plainText(text)).toBe(plain);
  });
});

describe("safe renderer", () => {
  it.each([
    ["plain text", "Rain falls.", "Rain falls."],
    [
      "markup and quotes, escaped",
      `<script>alert("x")</script> & 'q'`,
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;",
    ],
    [
      "an attribute injection, escaped",
      `<img src=x onerror="alert(1)">`,
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    ],
    ["a Markdown link, left as text", "[docs](javascript:alert(1))", "[docs](javascript:alert(1))"],
    ["dollar amounts, left as text", "$5 and $10", "$5 and $10"],
    ["a lone dollar", "It costs $5.", "It costs $5."],
    ["bold", "Rain is **water**.", "Rain is <strong>water</strong>."],
    ["italic", "Rain is *wet*.", "Rain is <em>wet</em>."],
    ["bold and italic together", "**Rain** is *wet*.", "<strong>Rain</strong> is <em>wet</em>."],
    ["stars around spaces, left as text", "2 * 3 * 4", "2 * 3 * 4"],
    ["bold around escaped markup", "**<b>**", "<strong>&lt;b&gt;</strong>"],
  ])("renders %s", (_case, text, html) => {
    expect(renderMarkup(text)).toBe(html);
  });

  it("renders inline maths with KaTeX, keeping the TeX source", () => {
    const html = renderMarkup("Area is $\\pi r^2$ here.");

    expect(html).toMatch(/^Area is <span class="katex">.*<\/span> here\.$/);
    expect(html).toContain('<annotation encoding="application/x-tex">\\pi r^2</annotation>');
    expect(html).not.toContain("$");
  });

  it("escapes markup inside maths", () => {
    const html = renderMarkup("$a<b$");

    expect(html).toContain('<annotation encoding="application/x-tex">a&lt;b</annotation>');
    expect(html).not.toContain("<b");
  });

  it("refuses links and HTML commands inside maths", () => {
    const html = renderMarkup("$\\href{javascript:alert(1)}{x} \\htmlClass{evil}{y}$");

    expect(html).not.toContain("href=");
    expect(html).not.toContain('class="evil"');
  });

  it("leaves stars inside maths alone", () => {
    expect(renderMarkup("$a*b*c$")).not.toContain("<em>");
  });

  it("shows broken TeX instead of throwing", () => {
    expect(() => renderMarkup("$\\frac{1$")).not.toThrow();
  });
});

describe("glossary tooltips", () => {
  const evaporation = { term: "evaporation", definition: "Water turning into **vapour**." };
  const tooltip = (shown: string, definitionHtml: string) =>
    `<abbr class="glossary-term" tabindex="0">${shown}<span class="glossary-tip" role="tooltip">${definitionHtml}</span></abbr>`;

  it("marks a term's first use only, matched case-insensitively, with its rendered definition", () => {
    const html = renderMarkup("Evaporation lifts water. Evaporation is slow.", [evaporation]);

    expect(html).toBe(
      `${tooltip("Evaporation", "Water turning into <strong>vapour</strong>.")} lifts water. Evaporation is slow.`,
    );
  });

  it.each([
    ["inside a word", "A bicycle.", [{ term: "cycle", definition: "d" }], "A bicycle."],
    [
      "inside a tag name",
      "**strong** wind",
      [{ term: "strong", definition: "d" }],
      `<strong>${tooltip("strong", "d")}</strong> wind`,
    ],
    [
      "inside an escaped character",
      "R&D and amp",
      [{ term: "amp", definition: "d" }],
      `R&amp;D and ${tooltip("amp", "d")}`,
    ],
    [
      "inside a longer term",
      "The water cycle.",
      [
        { term: "water", definition: "w" },
        { term: "water cycle", definition: "wc" },
      ],
      `The ${tooltip("water cycle", "wc")}.`,
    ],
  ])("never marks a term %s", (_case, text, glossary, html) => {
    expect(renderMarkup(text, glossary)).toBe(html);
  });

  it("never marks a term inside maths", () => {
    const html = renderMarkup("$katex$ and katex", [{ term: "katex", definition: "d" }]);

    expect(html.match(/glossary-term/g)).toHaveLength(1);
    expect(html.endsWith(` and ${tooltip("katex", "d")}`)).toBe(true);
  });

  it("matches a term with markup characters in it", () => {
    expect(renderMarkup("Spend on R&D.", [{ term: "R&D", definition: "Research." }])).toBe(
      `Spend on ${tooltip("R&amp;D", "Research.")}.`,
    );
  });

  describe("in Chinese text, which has no spaces between words", () => {
    const interest = { term: "复利", definition: "利息也生**利息**。" };

    it.each(["html", "mathml"] as const)("marks a Chinese term inside a sentence (%s maths)", (maths) => {
      expect(renderMarkup("银行按复利计算存款。复利让钱变多。", [interest], { maths })).toBe(
        `银行按${tooltip("复利", "利息也生<strong>利息</strong>。")}计算存款。复利让钱变多。`,
      );
    });

    it("marks a longer Chinese term over a shorter one it contains", () => {
      const glossary = [
        { term: "利息", definition: "short" },
        { term: "复利利息", definition: "long" },
      ];

      expect(renderMarkup("这是复利利息。", glossary)).toBe(`这是${tooltip("复利利息", "long")}。`);
    });

    it.each(["html", "mathml"] as const)(
      "marks a Latin term written against Chinese characters (%s maths)",
      (maths) => {
        const dna = { term: "DNA", definition: "遗传物质。" };

        expect(renderMarkup("细胞里的DNA很长。", [dna], { maths })).toBe(
          `细胞里的${tooltip("DNA", "遗传物质。")}很长。`,
        );
      },
    );

    it("still never marks a Latin term inside a Latin word next to Chinese", () => {
      expect(renderMarkup("这是bicycle。", [{ term: "cycle", definition: "d" }])).toBe("这是bicycle。");
    });
  });

  it("marks a term's first use once across a block text's paragraphs, never inside list tags", () => {
    const html = renderMarkup("- evaporation first\n\nThen evaporation again.", [evaporation], { block: true });

    expect(html).toBe(
      `<ul><li>${tooltip("evaporation", "Water turning into <strong>vapour</strong>.")} first</li></ul>` +
        "<p>Then evaporation again.</p>",
    );
  });
});

describe("block text", () => {
  const block = (text: string) => renderMarkup(text, [], { block: true });

  it.each([
    ["one paragraph", "Rain falls.", "<p>Rain falls.</p>"],
    ["paragraphs split by blank lines", "Rain falls.\n\nRivers flow.", "<p>Rain falls.</p><p>Rivers flow.</p>"],
    ["a line break inside a paragraph, read as a space", "Rain\nfalls.", "<p>Rain falls.</p>"],
    ["a list", "- sea\n- sky", "<ul><li>sea</li><li>sky</li></ul>"],
    [
      "a paragraph and its list in one chunk",
      "Stops:\n- **sea**\n- sky\nThen back.",
      "<p>Stops:</p><ul><li><strong>sea</strong></li><li>sky</li></ul><p>Then back.</p>",
    ],
    ["markup, escaped in a paragraph", "<script>x</script>", "<p>&lt;script&gt;x&lt;/script&gt;</p>"],
    ["a dash inside a line, left as text", "Sea - sky.", "<p>Sea - sky.</p>"],
    ["blank lines with spaces between paragraphs", "Rain.\n  \nRivers.", "<p>Rain.</p><p>Rivers.</p>"],
  ])("renders %s", (_case, text, html) => {
    expect(block(text)).toBe(html);
  });

  it("renders display maths on its own line with KaTeX, keeping its TeX", () => {
    const html = block("The rate is\n\n$$R = \\frac{V}{t}$$\n\nwhere $V$ is a volume.");

    expect(html).toMatch(
      /^<p>The rate is<\/p><p><span class="katex-display">.*<\/span><\/p><p>where <span class="katex">/,
    );
    expect(html).toContain('<annotation encoding="application/x-tex">R = \\frac{V}{t}</annotation>');
    expect(html).not.toContain("$");
  });

  it("renders display maths written over several lines", () => {
    expect(block("$$a +\nb$$")).toContain('<annotation encoding="application/x-tex">a +\nb</annotation>');
  });

  it("leaves $$ as text in inline text", () => {
    expect(renderMarkup("$$5$$")).not.toContain("katex-display");
  });

  it("renders maths as MathML alone when asked, for pages opened without KaTeX's styles", () => {
    const html = renderMarkup("Area $\\pi r^2$\n\n$$R = \\frac{V}{t}$$", [], { block: true, maths: "mathml" });

    expect(html).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML">');
    expect(html).toContain('<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">');
    expect(html).not.toContain("katex-html");
  });

  it("renders a glossary definition's maths as MathML too, when asked", () => {
    const html = renderMarkup("The rate.", [{ term: "rate", definition: "It is $V/t$." }], { maths: "mathml" });

    expect(html).toContain('<span class="glossary-tip" role="tooltip">It is <span class="katex"><math');
    expect(html).not.toContain("katex-html");
  });

  it("still leaves dollar amounts as text", () => {
    expect(block("$5 and $10")).toBe("<p>$5 and $10</p>");
  });
});
