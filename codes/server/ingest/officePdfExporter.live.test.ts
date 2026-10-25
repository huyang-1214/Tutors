import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createPowerShellOfficePdfExporter } from "./officePdfExporter";

// Drives the real Word and PowerPoint: close your own decks' unsaved work first, PowerPoint is single-instance.
const folder = mkdtempSync(join(tmpdir(), "grill-office-live-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const exporter = createPowerShellOfficePdfExporter(join(import.meta.dirname, "..", "..", "scripts", "export-pdf.ps1"));
const sha256Of = (path: string): string => createHash("sha256").update(readFileSync(path)).digest("hex");

// A copy of a fixture in the temp folder, as Ingest hands Office a copy inside the cache.
function copyOf(fixture: string): string {
  const path = join(folder, fixture);
  copyFileSync(join(import.meta.dirname, "fixtures", fixture), path);
  return path;
}

// The page count of the page tree. Office writes it uncompressed, and no outline is exported, so the largest
// /Count is the root's.
function pageCount(pdf: Buffer): number {
  const counts = [...pdf.toString("latin1").matchAll(/\/Count\s+(\d+)/g)].map((match) => Number(match[1]));
  return Math.max(0, ...counts);
}

describe("PowerShell OfficePdfExporter (live)", () => {
  it("finds Word and PowerPoint installed", async () => {
    expect(await exporter.missingApplication("docx")).toBeNull();
    expect(await exporter.missingApplication("pptx")).toBeNull();
  });

  it("exports a Word document to PDF, leaving the document unchanged", async () => {
    const input = copyOf("water-cycle.docx");
    const before = sha256Of(input);
    const output = join(folder, "water-cycle.pdf");

    await exporter.exportPdf(input, output, "docx");

    expect(readFileSync(output).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(sha256Of(input)).toBe(before);
  });

  it("exports every slide of a deck as one page, the hidden third slide included, leaving the deck unchanged", async () => {
    const input = copyOf("rain-deck.pptx");
    const before = sha256Of(input);
    const output = join(folder, "rain-deck.pdf");

    await exporter.exportPdf(input, output, "pptx");

    const pdf = readFileSync(output);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pageCount(pdf)).toBe(3);
    expect(sha256Of(input)).toBe(before);
  });
});
