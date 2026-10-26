import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFetchedPagesStore, type FetchedPagesStore } from "./fetchedPages";

const sha = (digit: string): string => digit.repeat(64);
const page = (sha256: string, address: string) => ({
  sha256,
  address,
  finalAddress: address,
  title: "Rain",
  type: "html" as const,
  contentType: "text/html; charset=gbk",
});

let cacheDir: string;
let store: FetchedPagesStore;

beforeEach(() => {
  cacheDir = mkdtempSync(join(tmpdir(), "fetched-pages-"));
  store = createFetchedPagesStore(cacheDir);
});

afterEach(() => {
  rmSync(cacheDir, { recursive: true, force: true });
});

describe("Fetched-pages store", () => {
  it("keeps an original with its addresses, title, type and Content-Type, by content hash", async () => {
    expect(await store.has(sha("a"))).toBe(false);
    expect(await store.read(sha("a"))).toBeNull();
    await store.store(page(sha("a"), "https://x.com/rain.html"), new Uint8Array([1, 2, 3]));
    expect(await store.has(sha("a"))).toBe(true);
    expect(await store.read(sha("a"))).toEqual({
      page: { ...page(sha("a"), "https://x.com/rain.html"), fetchedAt: expect.any(String) },
      bytes: new Uint8Array([1, 2, 3]),
    });
    // Nothing half-built is left beside the entry.
    expect(readdirSync(join(cacheDir, "fetched"))).toEqual([sha("a")]);
  });

  it("keeps the first entry when the same content is stored again", async () => {
    await store.store(page(sha("a"), "https://x.com/rain.html"), new Uint8Array([1]));
    await store.store(page(sha("a"), "https://x.com/copy.html"), new Uint8Array([1]));
    expect((await store.read(sha("a")))?.page.address).toBe("https://x.com/rain.html");
  });

  it("remembers what each address held last, with its server's validators", async () => {
    expect(await store.latest("https://x.com/rain.html")).toBeNull();
    await store.store(page(sha("a"), "https://x.com/rain.html"), new Uint8Array([1]));
    await store.remember({ address: "https://x.com/rain.html", sha256: sha("a"), etag: '"v1"' });
    expect(await store.latest("https://x.com/rain.html")).toEqual({
      address: "https://x.com/rain.html",
      sha256: sha("a"),
      etag: '"v1"',
    });

    await store.store(page(sha("b"), "https://x.com/rain.html"), new Uint8Array([2]));
    await store.remember({
      address: "https://x.com/rain.html",
      sha256: sha("b"),
      lastModified: "Mon, 05 Oct 2026 10:00:00 GMT",
    });
    expect(await store.latest("https://x.com/rain.html")).toEqual({
      address: "https://x.com/rain.html",
      sha256: sha("b"),
      lastModified: "Mon, 05 Oct 2026 10:00:00 GMT",
    });
    expect(await createFetchedPagesStore(cacheDir).latest("https://x.com/rain.html")).toMatchObject({
      sha256: sha("b"),
    });
  });

  it("has nothing for an address whose content entry is gone", async () => {
    await store.remember({ address: "https://x.com/gone.html", sha256: sha("c"), etag: '"v1"' });
    expect(await store.latest("https://x.com/gone.html")).toBeNull();
  });

  it("replaces an unfinished entry, and has nothing for what isn't a content hash", async () => {
    mkdirSync(join(cacheDir, "fetched", sha("b")), { recursive: true });
    writeFileSync(join(cacheDir, "fetched", sha("b"), "original"), "half");
    expect(await store.has(sha("b"))).toBe(false);
    await store.store(page(sha("b"), "https://x.com/b.html"), new Uint8Array([7]));
    expect((await store.read(sha("b")))?.bytes).toEqual(new Uint8Array([7]));

    for (const id of ["..", "../fetched", sha("b").toUpperCase(), ""]) expect(await store.read(id)).toBeNull();
  });
});
