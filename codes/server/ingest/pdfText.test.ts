// A PDF's text layer, for the Visual numbers check: read page by page, and cached by content.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createPdfTexts, readPdfText } from "./pdfText";

const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(import.meta.dirname, "fixtures", name)));

describe("readPdfText", () => {
  it("reads every page's text layer, in order, as one text", async () => {
    const text = await readPdfText(fixture("interest.pdf"));
    expect(text).toContain("£1,000 saved at 5% a year.");
    expect(text).toContain("simple interest gives £1,500.00");
    expect(text.indexOf("£1,000")).toBeLessThan(text.indexOf("£1,628.89"));
  });

  it("gives no text for a PDF with no text layer, such as a scan", async () => {
    expect((await readPdfText(fixture("scanned.pdf"))).trim()).toBe("");
  });

  it("gives no text for a PDF locked with a password, or bytes that aren't a PDF", async () => {
    expect(await readPdfText(fixture("locked.pdf"))).toBe("");
    expect(await readPdfText(new TextEncoder().encode("Not a PDF at all."))).toBe("");
  });
});

describe("the PDF text cache", () => {
  let cacheDir: string | undefined;
  afterEach(() => {
    if (cacheDir !== undefined) rmSync(cacheDir, { recursive: true, force: true });
    cacheDir = undefined;
  });

  const sha256 = "a".repeat(64);

  it("reads a PDF's text the first time it is asked for, and from the cache after that", async () => {
    cacheDir = mkdtempSync(join(tmpdir(), "pdf-text-"));
    const first = await createPdfTexts(cacheDir).textOf(sha256, async () => fixture("interest.pdf"));
    expect(first).toContain("£1,628.89");
    expect(readdirSync(cacheDir)).toEqual([`${sha256}-pdf-text-v1.txt`]);

    // Another app run: the PDF isn't read again.
    const later = await createPdfTexts(cacheDir).textOf(sha256, () => Promise.reject(new Error("Read again.")));
    expect(later).toBe(first);
  });

  it("caches a PDF with no text as having none", async () => {
    cacheDir = mkdtempSync(join(tmpdir(), "pdf-text-"));
    expect((await createPdfTexts(cacheDir).textOf(sha256, async () => fixture("locked.pdf"))).trim()).toBe("");
    expect(await createPdfTexts(cacheDir).textOf(sha256, () => Promise.reject(new Error("Read again.")))).toBe("");
  });

  it("gives no text, and caches nothing, when the PDF can't be read from disk", async () => {
    cacheDir = mkdtempSync(join(tmpdir(), "pdf-text-"));
    const missing = Object.assign(new Error("Gone."), { code: "ENOENT" });
    expect(await createPdfTexts(cacheDir).textOf(sha256, () => Promise.reject(missing))).toBe("");
    expect(readdirSync(cacheDir)).toEqual([]);
  });
});
