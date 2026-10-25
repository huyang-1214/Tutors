import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DocumentError } from "../errors";
import { createIngest, type Ingest } from "./ingest";
import { createFakeOfficePdfExporter } from "./officePdfExporter";

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", name)));
const text = (content: string): Uint8Array => new TextEncoder().encode(content);

const wordSha256 = "5d20b10208297436bdf9e596d2605d2d60a92d858225f75d85821874f2a62ddd";

let root: string | undefined;
afterEach(() => {
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

// An Ingest on a fresh temp cache, and a Session folder to ingest into.
function setUp(converterVersion?: number): { ingest: Ingest; cacheDir: string; sessionFolder: string } {
  root = mkdtempSync(join(tmpdir(), "grill-ingest-"));
  const cacheDir = join(root, "cache");
  const sessionFolder = join(root, "session");
  mkdirSync(cacheDir);
  const ingest = createIngest({ cacheDir, exporter: createFakeOfficePdfExporter(), converterVersion });
  return { ingest, cacheDir, sessionFolder };
}

// Ingests the files into the Session folder and returns the Documents and each extracted text by Document name.
async function ingestInto(
  ingest: Ingest,
  sessionFolder: string,
  files: { fileName: string; bytes: Uint8Array }[],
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

  it("turns an HTML page into Markdown without its head, scripts or styles", async () => {
    const { ingest, sessionFolder } = setUp();
    const page = [
      "<!doctype html><html><head><title>Old title</title><style>h1 { color: red }</style></head>",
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
      ["# Clouds", "", "Cumulus_clouds are *puffy*.", "", "## Kinds", "", "-   Cirrus", "-   Stratus", ""].join("\n"),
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
    expect(readdirSync(entry).sort()).toEqual(["meta.json", "text.md"]);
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

  it("converts everything again after a converter version bump", async () => {
    const { ingest, cacheDir, sessionFolder } = setUp();
    await ingestInto(ingest, sessionFolder, [word]);
    writeFileSync(join(cacheDir, `${wordSha256}-v2`, "text.md"), "Old converter output.\n");

    const bumped = createIngest({ cacheDir, exporter: createFakeOfficePdfExporter(), converterVersion: 3 });
    const checked = await bumped.check([{ name: "water-cycle.docx", sha256: wordSha256 }]);
    const { extracted } = await ingestInto(bumped, join(sessionFolder, "..", "other"), [word]);

    expect(checked).toEqual([{ name: "water-cycle.docx", conversion: "needed" }]);
    expect(extracted("water-cycle.docx")).toMatch(/^# Water cycle\n/);
    expect(readdirSync(cacheDir).sort()).toEqual([`${wordSha256}-v2`, `${wordSha256}-v3`]);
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
    expect(readdirSync(entry).sort()).toEqual(["meta.json", "text.md"]);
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
      ["paper.pdf", "notes.txt", "README.md", "slides.pptx", "page.HTM"].map((name) => ({ name, sha256 })),
    );

    expect(checked).toEqual([
      { name: "paper.pdf", conversion: "none" },
      { name: "notes.txt", conversion: "none" },
      { name: "README.md", conversion: "none" },
      {
        name: "slides.pptx",
        conversion: "none",
        problem: "only PDF, DOCX, XLSX, CSV, HTML, TXT and MD files are supported",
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
      [word, { fileName: "slides.pptx", bytes: text("x") }],
      "slides.pptx can't be used: only PDF, DOCX, XLSX, CSV, HTML, TXT and MD files are supported.",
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
    expect(readdirSync(join(sessionFolder, "docs", "extracted"))).toEqual(["water-cycle.docx.md"]);
  });
});
