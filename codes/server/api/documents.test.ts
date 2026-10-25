import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, type DroppedFile, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const word: DroppedFile = {
  name: "water-cycle.docx",
  content: new Uint8Array(readFileSync(join(import.meta.dirname, "..", "ingest", "fixtures", "water-cycle.docx"))),
};
const wordSha256 = "5d20b10208297436bdf9e596d2605d2d60a92d858225f75d85821874f2a62ddd";
const deck: DroppedFile = {
  name: "rain-deck.pptx",
  content: new Uint8Array(readFileSync(join(import.meta.dirname, "..", "ingest", "fixtures", "rain-deck.pptx"))),
};

function checkDocuments(app: TestApp, body: unknown): Promise<Response> {
  return app.request("/api/documents/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("checking dropped files before Start", () => {
  it("says per file whether it is read as it is, already converted under any name, or still to convert", async () => {
    harness = await createTestApp();
    const files = [
      { name: "Lecture notes.docx", sha256: wordSha256 },
      { name: "paper.pdf", sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" },
    ];
    const before = await (await checkDocuments(harness, { files })).json();

    await postSession(harness, { name: "Water cycle", files: [word] });
    const after = await checkDocuments(harness, { files });

    expect(before).toEqual({
      files: [
        { name: "Lecture notes.docx", conversion: "needed" },
        { name: "paper.pdf", conversion: "none" },
      ],
    });
    expect(after.status).toBe(200);
    expect(await after.json()).toEqual({
      files: [
        { name: "Lecture notes.docx", conversion: "cached" },
        { name: "paper.pdf", conversion: "none" },
      ],
    });
  });

  it("names the problem of a file that can't be used", async () => {
    harness = await createTestApp();

    const response = await checkDocuments(harness, { files: [{ name: "slides.key", sha256: wordSha256 }] });

    expect(await response.json()).toEqual({
      files: [
        {
          name: "slides.key",
          conversion: "none",
          problem: "only PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files are supported",
        },
      ],
    });
  });

  it.each([[{ files: [{ name: "a.docx", sha256: "not a hash" }] }], [{}], ["not json"]])(
    "answers an invalid request with 400 (%#)",
    async (body) => {
      harness = await createTestApp();

      const response = await checkDocuments(harness, body);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "Invalid request." });
    },
  );
});

describe("a Session with converted Documents", () => {
  it("keeps the original copy, its extracted text, its PDF export and their paths in the Session record", async () => {
    harness = await createTestApp();

    const response = await postSession(harness, { name: "Water cycle", files: [word] });

    expect(response.status).toBe(201);
    expect((await response.json()).session.files).toEqual([
      {
        name: "water-cycle.docx",
        type: "docx",
        path: "docs/water-cycle.docx",
        sha256: wordSha256,
        extractedPath: "docs/extracted/water-cycle.docx.md",
        pdfExportPath: "docs/extracted/water-cycle.docx.pdf",
      },
    ]);
    const docs = join(harness.folders.sessionsFolder, "Water cycle", "docs");
    expect(readdirSync(join(docs, "extracted"))).toEqual(["water-cycle.docx.md", "water-cycle.docx.pdf"]);
    expect(readdirSync(harness.folders.cacheDir)).toEqual([`${wordSha256}-v2`]);
    expect(harness.exporter.exports).toHaveLength(1);
  });

  it("serves a deck's slides as text and its PDF export as a PDF, exporting it once for every Session", async () => {
    harness = await createTestApp();

    await postSession(harness, { name: "Rain", files: [deck] });
    await postSession(harness, { name: "Rain again", files: [{ ...deck, name: "Copy of the deck.pptx" }] });
    const text = await harness.request("/api/sessions/Rain/documents/rain-deck.pptx?as=text");
    const pdf = await harness.request("/api/sessions/Rain%20again/documents/Copy%20of%20the%20deck.pptx?as=pdf");

    expect(await text.text()).toMatch(/^## Slide 1\n\nWater cycle\n\nWater moves between the sea & the air\.\n/);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(await pdf.text()).toBe("%PDF-1.4\n% fake Office export\n%%EOF\n");
    expect(harness.exporter.exports.map(({ type }) => type)).toEqual(["pptx"]);
  });

  it("names a missing Office application as the file's problem, and rejects a Session that needs it", async () => {
    harness = await createTestApp();
    harness.exporter.missing.add("docx");

    const checked = await checkDocuments(harness, { files: [{ name: "water-cycle.docx", sha256: wordSha256 }] });
    const response = await postSession(harness, { name: "Water cycle", files: [word] });

    expect(await checked.json()).toEqual({
      files: [
        {
          name: "water-cycle.docx",
          conversion: "needed",
          problem: "Microsoft Word isn't installed, and it's needed to export the file to PDF",
        },
      ],
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error:
        "water-cycle.docx can't be used: Microsoft Word isn't installed, and it's needed to export the file to PDF.",
    });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual([]);
  });

  it("serves the extracted text to the viewer, and the original only as a download", async () => {
    harness = await createTestApp();
    const page = { name: "page.html", content: "<h1>Rain</h1><script>alert(1)</script>" };
    await postSession(harness, { name: "Docs", files: [word, page] });

    const text = await harness.request("/api/sessions/Docs/documents/water-cycle.docx?as=text");
    const original = await harness.request("/api/sessions/Docs/documents/water-cycle.docx?as=original");
    const html = await harness.request("/api/sessions/Docs/documents/page.html");
    const htmlText = await harness.request("/api/sessions/Docs/documents/page.html?as=text");

    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await text.text()).toMatch(/^# Water cycle\n\nWater moves between the sea/);
    expect(original.headers.get("content-type")).toBe("application/octet-stream");
    expect(original.headers.get("content-disposition")).toBe(`attachment; filename*=UTF-8''water-cycle.docx`);
    expect(original.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(word.content);
    expect(html.headers.get("content-type")).toBe("application/octet-stream");
    expect(html.headers.get("content-disposition")).toBe(`attachment; filename*=UTF-8''page.html`);
    expect(await htmlText.text()).toBe("# Rain\n");
  });

  it("names the download by its Document name, encoded", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Docs", files: [{ ...word, name: "Größe (v2).docx" }] });

    const original = await harness.request(`/api/sessions/Docs/documents/${encodeURIComponent("Größe (v2).docx")}`);

    expect(original.headers.get("content-disposition")).toBe(
      `attachment; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20%28v2%29.docx`,
    );
  });

  it("lists a converted Document to Claude by its extracted text and any PDF export in the Briefing prompt", async () => {
    harness = await createTestApp();

    await postSession(harness, {
      name: "Water cycle",
      files: [word, { name: "page.html", content: "<h1>Rain</h1>" }, { name: "notes.txt", content: "Rain." }],
    });
    await harness.whenIdle("Water cycle");

    const [request] = harness.runner.requestsFor("brief");
    expect(request?.prompt).toContain(
      [
        "Documents:",
        "- water-cycle.docx: text docs/extracted/water-cycle.docx.md; PDF docs/extracted/water-cycle.docx.pdf (open it only for pages with equations, charts or images)",
        "- page.html: text docs/extracted/page.html.md",
        "- notes.txt: docs/notes.txt",
      ].join("\n"),
    );
  });

  it("rejects the whole batch with 400 when a file can't be converted, writing no Session", async () => {
    harness = await createTestApp();

    const response = await postSession(harness, {
      name: "Broken",
      files: [
        { name: "ok.md", content: "ok" },
        { name: "broken.xlsx", content: "not a workbook" },
      ],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "broken.xlsx couldn't be converted to text." });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual([]);
  });
});
