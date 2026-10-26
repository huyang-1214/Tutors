import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DocumentError } from "../errors";
import { createIngest, type DroppedDocument, type Ingest } from "./ingest";
import { createFakeOfficePdfExporter, type OfficePdfExporter } from "./officePdfExporter";

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", name)));
const text = (content: string): Uint8Array => new TextEncoder().encode(content);

const wordSha256 = "5d20b10208297436bdf9e596d2605d2d60a92d858225f75d85821874f2a62ddd";

let root: string | undefined;
afterEach(() => {
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

// An Ingest on a fresh temp cache, and a Session folder to ingest into.
function setUp(exporter: OfficePdfExporter = createFakeOfficePdfExporter()): {
  ingest: Ingest;
  cacheDir: string;
  sessionFolder: string;
} {
  root = mkdtempSync(join(tmpdir(), "grill-ingest-"));
  const cacheDir = join(root, "cache");
  const sessionFolder = join(root, "session");
  mkdirSync(cacheDir);
  const ingest = createIngest({ cacheDir, exporter });
  return { ingest, cacheDir, sessionFolder };
}

// Ingests the files into the Session folder and returns the Documents and each extracted text by Document name.
async function ingestInto(
  ingest: Ingest,
  sessionFolder: string,
  files: DroppedDocument[],
): Promise<{ documents: unknown[]; extracted: (name: string) => string }> {
  const batch = await ingest.prepare(files);
  await batch.writeInto(sessionFolder);
  return {
    documents: batch.documents,
    extracted: (name) => readFileSync(join(sessionFolder, "docs", "extracted", `${name}.md`), "utf8"),
  };
}

describe("converters", () => {
  it("turns a Word document into Markdown headings, paragraphs and - bullets, keeping its characters as typed", async () => {
    const { ingest, sessionFolder } = setUp();

    const { documents, extracted } = await ingestInto(ingest, sessionFolder, [
      { fileName: "water-cycle.docx", bytes: fixture("water-cycle.docx") },
    ]);

    expect(documents).toEqual([
      {
        name: "water-cycle.docx",
        type: "docx",
        path: "docs/water-cycle.docx",
        sha256: wordSha256,
        extractedPath: "docs/extracted/water-cycle.docx.md",
        pdfExportPath: "docs/extracted/water-cycle.docx.pdf",
      },
    ]);
    expect(extracted("water-cycle.docx")).toBe(
      [
        "# Water cycle",
        "",
        "Water moves between the sea, the air and the land. Keep *stars*, 2 * 3 and snake_case_names as typed.",
        "",
        "## Evaporation",
        "",
        "The sun heats the sea.",
        "",
        "-   Warm water rises as vapour.",
        "-   Cool vapour forms clouds.",
        "",
        "## Rain",
        "",
        "Clouds release rain over the land.",
        "",
      ].join("\n"),
    );
  });

  it("turns an HTML page into Markdown under its title, without its head, scripts or styles", async () => {
    const { ingest, sessionFolder } = setUp();
    const page = [
      "<!doctype html><html><head><title>Cloud atlas</title><style>h1 { color: red }</style></head>",
      "<body><h1>Clouds</h1><script>alert('hi')</script><p>Cumulus_clouds are *puffy*.</p>",
      "<h2>Kinds</h2><ul><li>Cirrus</li><li>Stratus</li></ul></body></html>",
    ].join("\n");

    const { documents, extracted } = await ingestInto(ingest, sessionFolder, [
      { fileName: "clouds.htm", bytes: text(page) },
    ]);

    expect(documents).toMatchObject([
      { name: "clouds.htm", type: "html", extractedPath: "docs/extracted/clouds.htm.md" },
    ]);
    expect(extracted("clouds.htm")).toBe(
      [
        "# Cloud atlas",
        "",
        "# Clouds",
        "",
        "Cumulus_clouds are *puffy*.",
        "",
        "## Kinds",
        "",
        "-   Cirrus",
        "-   Stratus",
        "",
      ].join("\n"),
    );
  });

  it("reads a fetched HTML page in the charset its web server declared", async () => {
    const { ingest, sessionFolder } = setUp();
    // "中文" in GBK.
    const bytes = new Uint8Array([...text("<p>"), 0xd6, 0xd0, 0xce, 0xc4, ...text("</p>")]);

    const { extracted } = await ingestInto(ingest, sessionFolder, [{ fileName: "page.html", bytes, charset: "gbk" }]);

    expect(extracted("page.html")).toBe("中文\n");
  });

  it("turns a deck into a section per slide in presentation order, keeping each paragraph's runs and spaces, with its notes", async () => {
    const { ingest, sessionFolder } = setUp();

    const { documents, extracted } = await ingestInto(ingest, sessionFolder, [
      { fileName: "rain-deck.pptx", bytes: fixture("rain-deck.pptx") },
    ]);

    expect(documents).toMatchObject([{ type: "pptx", extractedPath: "docs/extracted/rain-deck.pptx.md" }]);
    expect(extracted("rain-deck.pptx")).toBe(
      [
        "## Slide 1",
        "",
        "Water cycle",
        "",
        "Water moves between the sea & the air.",
        "",
        "**Notes:** Start with a question.",
        "",
        "## Slide 2",
        "",
        "Evaporation",
        "",
        "The sun heats the sea.",
        "Warm water rises.",
        "",
        "Vapour cools at < 0 °C high up.",
        "",
        "Heat in",
        "",
        "## Slide 3",
        "",
        "Rain",
        "",
        "Clouds release rain over the land.",
        "",
        "**Notes:** Hidden in the show,",
        "",
        "but page 3 of the PDF.",
        "",
      ].join("\n"),
    );
  });

  it("turns a workbook into one table per non-empty sheet, with ISO dates, formula results and rich text joined", async () => {
    const { ingest, sessionFolder } = setUp();

    const { documents, extracted } = await ingestInto(ingest, sessionFolder, [
      { fileName: "rainfall.xlsx", bytes: fixture("rainfall.xlsx") },
    ]);

    expect(documents).toMatchObject([{ type: "xlsx", extractedPath: "docs/extracted/rainfall.xlsx.md" }]);
    expect(extracted("rainfall.xlsx")).toBe(
      [
        "## Sheet: Readings",
        "",
        "| Date | Site | Rain (mm) | Doubled |",
        "| --- | --- | --- | --- |",
        "| 2026-03-14 | North hill | 12.5 | 25 |",
        "| 2026-03-15 | Valley | 3 | 6 |",
        "",
        "## Sheet: Notes",
        "",
        "| Gauge \\| checked weekly |",
        "| --- |",
        "",
      ].join("\n"),
    );
  });

  it("reads a CSV file by RFC 4180 into a table named after the file: BOM, quotes, doubled quotes, line breaks", async () => {
    const { ingest, sessionFolder } = setUp();
    const csv = '﻿Site,Note,Rain\r\nNorth,"wet, windy",12\r\n"Valley","said ""heavy""","3\r\nthen 4"\r\n';

    const { documents, extracted } = await ingestInto(ingest, sessionFolder, [
      { fileName: "gauges.v2.csv", bytes: text(csv) },
    ]);

    expect(documents).toMatchObject([{ type: "csv", extractedPath: "docs/extracted/gauges.v2.csv.md" }]);
    expect(extracted("gauges.v2.csv")).toBe(
      [
        "## Sheet: gauges.v2",
        "",
        "| Site | Note | Rain |",
        "| --- | --- | --- |",
        "| North | wet, windy | 12 |",
        '| Valley | said "heavy" | 3<br>then 4 |',
        "",
      ].join("\n"),
    );
  });
});

describe("conversion cache", () => {
  const word = { fileName: "water-cycle.docx", bytes: fixture("water-cycle.docx") };

  it("keeps a converted text under its content hash and converter version, with its metadata", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();

    const { extracted } = await ingestInto(ingest, sessionFolder, [word]);

    expect(readdirSync(cacheDir)).toEqual([`${wordSha256}-v2`]);
    const entry = join(cacheDir, `${wordSha256}-v2`);
    expect(readdirSync(entry).sort()).toEqual(["export.pdf", "meta.json", "text.md"]);
    expect(readFileSync(join(entry, "text.md"), "utf8")).toBe(extracted("water-cycle.docx"));
    expect(JSON.parse(readFileSync(join(entry, "meta.json"), "utf8"))).toMatchObject({
      sha256: wordSha256,
      type: "docx",
      converterVersion: 2,
    });
  });

  it("reuses a converted text for the same content under any name, in any Session", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    const renamed = [{ name: "Renamed copy.docx", sha256: wordSha256 }];
    expect(await ingest.check(renamed)).toEqual([{ name: "Renamed copy.docx", conversion: "needed" }]);
    await ingestInto(ingest, sessionFolder, [word]);
    writeFileSync(join(cacheDir, `${wordSha256}-v2`, "text.md"), "From the cache.\n");

    const later = createIngest({ cacheDir, exporter: createFakeOfficePdfExporter() });
    const checked = await later.check(renamed);
    const { extracted } = await ingestInto(later, join(sessionFolder, "..", "other"), [
      { fileName: "Renamed copy.docx", bytes: word.bytes },
    ]);

    expect(checked).toEqual([{ name: "Renamed copy.docx", conversion: "cached" }]);
    expect(extracted("Renamed copy.docx")).toBe("From the cache.\n");
  });

  it("converts again when the content changes", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    await ingestInto(ingest, sessionFolder, [{ fileName: "page.html", bytes: text("<h1>First</h1>") }]);
    const changed = [{ name: "page.html", sha256: createHash("sha256").update("<h1>Second</h1>").digest("hex") }];

    const checked = await ingest.check(changed);
    const { extracted } = await ingestInto(ingest, join(sessionFolder, "..", "other"), [
      { fileName: "page.html", bytes: text("<h1>Second</h1>") },
    ]);

    expect(checked).toEqual([{ name: "page.html", conversion: "needed" }]);
    expect(extracted("page.html")).toBe("# Second\n");
    expect(readdirSync(cacheDir)).toHaveLength(2);
  });

  it("converts a type's Documents again after its converter's version bump, and no others", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    const page = { fileName: "page.html", bytes: text("<h1>Rain</h1>") };
    const pageSha256 = createHash("sha256").update(page.bytes).digest("hex");
    await ingestInto(ingest, sessionFolder, [word, page]);
    writeFileSync(join(cacheDir, `${wordSha256}-v2`, "text.md"), "Old converter output.\n");

    const bumped = createIngest({
      cacheDir,
      exporter: createFakeOfficePdfExporter(),
      converterVersions: { docx: 3 },
    });
    const checked = await bumped.check([
      { name: "water-cycle.docx", sha256: wordSha256 },
      { name: "page.html", sha256: pageSha256 },
    ]);
    const { extracted } = await ingestInto(bumped, join(sessionFolder, "..", "other"), [word]);

    expect(checked).toEqual([
      { name: "water-cycle.docx", conversion: "needed" },
      { name: "page.html", conversion: "cached" },
    ]);
    expect(extracted("water-cycle.docx")).toMatch(/^# Water cycle\n/);
    expect(readdirSync(cacheDir).sort()).toEqual([`${wordSha256}-v2`, `${wordSha256}-v3`, `${pageSha256}-v3`].sort());
  });

  it("converts HTML pages cached by the converter before main-text extraction again, keeping other types' text", async () => {
    const { cacheDir, sessionFolder } = setUp();
    const page = { fileName: "page.html", bytes: text("<nav>Menu</nav><main><h1>Rain</h1></main>") };
    const pageSha256 = createHash("sha256").update(page.bytes).digest("hex");
    const oldEntry = (sha256: string, type: string, cached: string): void => {
      const entry = join(cacheDir, `${sha256}-v2`);
      mkdirSync(entry);
      writeFileSync(join(entry, "text.md"), cached);
      writeFileSync(join(entry, "export.pdf"), "%PDF-1.4 old");
      const meta = { sha256, type, converterVersion: 2, convertedAt: "2026-10-01T00:00:00.000Z" };
      writeFileSync(join(entry, "meta.json"), JSON.stringify(meta));
    };
    oldEntry(wordSha256, "docx", "Word text from before.\n");
    oldEntry(pageSha256, "html", "Menu\n\n# Rain\n");

    const { extracted } = await ingestInto(
      createIngest({ cacheDir, exporter: createFakeOfficePdfExporter() }),
      sessionFolder,
      [word, page],
    );

    expect(extracted("water-cycle.docx")).toBe("Word text from before.\n");
    expect(extracted("page.html")).toBe("# Rain\n");
  });

  it("treats an entry without its metadata as unfinished, and replaces it", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    const entry = join(cacheDir, `${wordSha256}-v2`);
    mkdirSync(entry, { recursive: true });
    writeFileSync(join(entry, "text.md"), "Half written");

    const checked = await ingest.check([{ name: "water-cycle.docx", sha256: wordSha256 }]);
    const { extracted } = await ingestInto(ingest, sessionFolder, [word]);

    expect(checked).toEqual([{ name: "water-cycle.docx", conversion: "needed" }]);
    expect(extracted("water-cycle.docx")).toMatch(/^# Water cycle\n/);
    expect(readdirSync(entry).sort()).toEqual(["export.pdf", "meta.json", "text.md"]);
    expect(readFileSync(join(entry, "text.md"), "utf8")).toMatch(/^# Water cycle\n/);
  });

  it("lets two Sessions convert the same content at once: one entry wins and both get the text", async () => {
    const { cacheDir, sessionFolder } = setUp();
    const ingests = [1, 2].map(() => createIngest({ cacheDir, exporter: createFakeOfficePdfExporter() }));

    const results = await Promise.all(
      ingests.map((ingest, index) => ingestInto(ingest, `${sessionFolder}-${index}`, [word])),
    );

    for (const { extracted } of results) expect(extracted("water-cycle.docx")).toMatch(/^# Water cycle\n/);
    expect(readdirSync(cacheDir)).toEqual([`${wordSha256}-v2`]);
  });

  it("checks PDF, TXT and MD files as read as they are, and names the problem of an unsupported type", async () => {
    const { ingest } = setUp();
    const sha256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    const checked = await ingest.check(
      ["paper.pdf", "notes.txt", "README.md", "slides.key", "page.HTM"].map((name) => ({ name, sha256 })),
    );

    expect(checked).toEqual([
      { name: "paper.pdf", conversion: "none" },
      { name: "notes.txt", conversion: "none" },
      { name: "README.md", conversion: "none" },
      {
        name: "slides.key",
        conversion: "none",
        problem: "only PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files are supported",
      },
      { name: "page.HTM", conversion: "needed" },
    ]);
  });
});

describe("a dropped batch", () => {
  const ok = { fileName: "ok.md", bytes: text("ok") };
  const word = { fileName: "water-cycle.docx", bytes: fixture("water-cycle.docx") };

  it.each([
    [[], "Add at least one document."],
    [
      [word, { fileName: "slides.key", bytes: text("x") }],
      "slides.key can't be used: only PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files are supported.",
    ],
    [[word, { fileName: "empty.csv", bytes: text("") }], "empty.csv is empty."],
    [[word, ok, { fileName: "copy.txt", bytes: text("ok") }], "copy.txt has the same content as ok.md."],
    [[ok, { fileName: "broken.docx", bytes: text("not a zip") }], "broken.docx couldn't be converted to text."],
  ])("is rejected whole before anything is converted or written (%#)", async (files, message) => {
    const { ingest, cacheDir, sessionFolder } = setUp();

    const error: unknown = await ingest.prepare(files).catch((rejected: unknown) => rejected);

    expect(error).toBeInstanceOf(DocumentError);
    expect((error as Error).message).toBe(message);
    expect(readdirSync(cacheDir, { recursive: true })).toEqual([]);
    expect(existsSync(sessionFolder)).toBe(false);
  });

  it("copies every original unchanged, beside the extracted text of the ones converted", async () => {
    const { ingest, sessionFolder } = setUp();

    await ingestInto(ingest, sessionFolder, [ok, word]);

    const sha256Of = (path: string): string => createHash("sha256").update(readFileSync(path)).digest("hex");
    expect(sha256Of(join(sessionFolder, "docs", "water-cycle.docx"))).toBe(wordSha256);
    expect(readFileSync(join(sessionFolder, "docs", "ok.md"), "utf8")).toBe("ok");
    expect(readdirSync(join(sessionFolder, "docs", "extracted"))).toEqual([
      "water-cycle.docx.md",
      "water-cycle.docx.pdf",
    ]);
  });
});

describe("Office PDF export", () => {
  const deck = { fileName: "rain-deck.pptx", bytes: fixture("rain-deck.pptx") };
  const deckSha256 = "1e0f66bf71aa22e432e784408beb1ab681519316fbb4b4ab8d8aa9a28b489eb2";
  const word = { fileName: "water-cycle.docx", bytes: fixture("water-cycle.docx") };
  const stubPdf = "%PDF-1.4\n% fake Office export\n%%EOF\n";

  it("exports Word and PowerPoint Documents to PDF from a copy inside the cache, never from the original", async () => {
    const exporter = createFakeOfficePdfExporter();
    const { ingest, cacheDir, sessionFolder } = setUp(exporter);

    const { documents } = await ingestInto(ingest, sessionFolder, [
      deck,
      word,
      { fileName: "notes.md", bytes: text("Rain.") },
    ]);

    expect(documents).toEqual([
      {
        name: "rain-deck.pptx",
        type: "pptx",
        path: "docs/rain-deck.pptx",
        sha256: deckSha256,
        extractedPath: "docs/extracted/rain-deck.pptx.md",
        pdfExportPath: "docs/extracted/rain-deck.pptx.pdf",
      },
      {
        name: "water-cycle.docx",
        type: "docx",
        path: "docs/water-cycle.docx",
        sha256: wordSha256,
        extractedPath: "docs/extracted/water-cycle.docx.md",
        pdfExportPath: "docs/extracted/water-cycle.docx.pdf",
      },
      { name: "notes.md", type: "md", path: "docs/notes.md", sha256: expect.any(String) },
    ]);
    expect(readFileSync(join(sessionFolder, "docs", "extracted", "rain-deck.pptx.pdf"), "utf8")).toBe(stubPdf);
    expect(readFileSync(join(sessionFolder, "docs", "extracted", "water-cycle.docx.pdf"), "utf8")).toBe(stubPdf);
    expect(exporter.exports.map(({ type, inputSha256 }) => [type, inputSha256])).toEqual([
      ["pptx", deckSha256],
      ["docx", wordSha256],
    ]);
    for (const { inputPath, outputPath } of exporter.exports) {
      expect(inputPath.startsWith(join(cacheDir, sep))).toBe(true);
      expect(outputPath.startsWith(join(cacheDir, sep))).toBe(true);
      expect(existsSync(inputPath)).toBe(false);
    }
    expect(exporter.exports[0]?.inputPath).toMatch(/\.pptx$/);
    expect(exporter.exports[1]?.inputPath).toMatch(/\.docx$/);
    const entry = join(cacheDir, `${deckSha256}-v2`);
    expect(readdirSync(entry).sort()).toEqual(["export.pdf", "meta.json", "text.md"]);
    expect(readFileSync(join(entry, "export.pdf"), "utf8")).toBe(stubPdf);
  });

  it("reuses a cached PDF export for the same content under any name, without exporting again", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    await ingestInto(ingest, sessionFolder, [deck]);
    writeFileSync(join(cacheDir, `${deckSha256}-v2`, "export.pdf"), "%PDF-1.4 from the cache");

    const exporter = createFakeOfficePdfExporter();
    const later = createIngest({ cacheDir, exporter });
    const checked = await later.check([{ name: "Renamed deck.pptx", sha256: deckSha256 }]);
    const other = join(sessionFolder, "..", "other");
    const { documents } = await ingestInto(later, other, [{ fileName: "Renamed deck.pptx", bytes: deck.bytes }]);

    expect(checked).toEqual([{ name: "Renamed deck.pptx", conversion: "cached" }]);
    expect(exporter.exports).toEqual([]);
    expect(documents).toMatchObject([{ pdfExportPath: "docs/extracted/Renamed deck.pptx.pdf" }]);
    expect(readFileSync(join(other, "docs", "extracted", "Renamed deck.pptx.pdf"), "utf8")).toBe(
      "%PDF-1.4 from the cache",
    );
  });

  it("exports again when a cached Word or PowerPoint entry has lost its PDF export", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    await ingestInto(ingest, sessionFolder, [word]);
    const entry = join(cacheDir, `${wordSha256}-v2`);
    rmSync(join(entry, "export.pdf"));

    const exporter = createFakeOfficePdfExporter();
    const later = createIngest({ cacheDir, exporter });
    const checked = await later.check([{ name: "water-cycle.docx", sha256: wordSha256 }]);
    const { documents } = await ingestInto(later, join(sessionFolder, "..", "other"), [word]);

    expect(checked).toEqual([{ name: "water-cycle.docx", conversion: "needed" }]);
    expect(exporter.exports).toHaveLength(1);
    expect(documents).toMatchObject([{ pdfExportPath: "docs/extracted/water-cycle.docx.pdf" }]);
    expect(readdirSync(entry).sort()).toEqual(["export.pdf", "meta.json", "text.md"]);
  });

  it("names the missing Office application as the file's problem, and rejects a batch that needs it", async () => {
    const exporter = createFakeOfficePdfExporter();
    exporter.missing.add("pptx");
    const { ingest, cacheDir, sessionFolder } = setUp(exporter);

    const checked = await ingest.check([
      { name: "rain-deck.pptx", sha256: deckSha256 },
      { name: "water-cycle.docx", sha256: wordSha256 },
    ]);
    const error: unknown = await ingest.prepare([word, deck]).catch((rejected: unknown) => rejected);

    expect(checked).toEqual([
      {
        name: "rain-deck.pptx",
        conversion: "needed",
        problem: "Microsoft PowerPoint isn't installed, and it's needed to export the file to PDF",
      },
      { name: "water-cycle.docx", conversion: "needed" },
    ]);
    expect(error).toBeInstanceOf(DocumentError);
    expect((error as Error).message).toBe(
      "rain-deck.pptx can't be used: Microsoft PowerPoint isn't installed, and it's needed to export the file to PDF.",
    );
    expect(exporter.exports).toEqual([]);
    expect(readdirSync(cacheDir)).toEqual([]);
    expect(existsSync(sessionFolder)).toBe(false);
  });

  it("needs no Office for a Document already converted and exported", async () => {
    const exporter = createFakeOfficePdfExporter();
    const { ingest, sessionFolder } = setUp(exporter);
    await ingestInto(ingest, sessionFolder, [word]);
    exporter.missing.add("docx");

    const checked = await ingest.check([{ name: "water-cycle.docx", sha256: wordSha256 }]);
    const { documents } = await ingestInto(ingest, join(sessionFolder, "..", "other"), [word]);

    expect(checked).toEqual([{ name: "water-cycle.docx", conversion: "cached" }]);
    expect(documents).toMatchObject([{ pdfExportPath: "docs/extracted/water-cycle.docx.pdf" }]);
    expect(exporter.exports).toHaveLength(1);
  });

  it("rejects the whole batch when Office fails to export a file, caching nothing for it", async () => {
    const failing: OfficePdfExporter = {
      missingApplication: async () => null,
      exportPdf: async () => {
        throw new Error("PowerPoint stopped responding.");
      },
    };
    const { ingest, cacheDir, sessionFolder } = setUp(failing);

    const error: unknown = await ingest.prepare([deck]).catch((rejected: unknown) => rejected);

    expect(error).toBeInstanceOf(DocumentError);
    expect((error as Error).message).toBe("rain-deck.pptx couldn't be exported to PDF.");
    expect(readdirSync(cacheDir)).toEqual([]);
    expect(existsSync(sessionFolder)).toBe(false);
  });
});
