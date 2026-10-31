// The fetched-pages store: `<cacheDir>/fetched/<sha256>/` keeps a fetched page's or linked file's original bytes, with
// where it was found and fetched from, its title, type and Content-Type, so Start makes Documents of exactly what the
// crawl fetched, and a later crawl knows what it fetched before. Kept by content, so the same content found again (at
// another address, by another crawl) keeps its first entry; `<cacheDir>/fetched-found-at/<sha256>/` records every
// address the content was found at, so it is read back under the address it was found at this time, and under none it
// never was. `<cacheDir>/fetched-addresses/` indexes the addresses: for each, the content last fetched from it and its
// server's validators (ETag, Last-Modified), so a later crawl asks for the page only if it changed. Never cleaned, as
// the conversion cache isn't.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { fetchedAddressSchema, fetchedPageSchema, type FetchedAddress, type FetchedPage } from "../../shared/schemas";
import { renameWithRetries, writeJsonAtomically } from "../files";

export type StoredPage = { page: FetchedPage; bytes: Uint8Array };

export type FetchedPagesStore = {
  // Whether a complete entry holds this content.
  has(sha256: string): Promise<boolean>;
  // The entry for this content hash, or null when there is none (or `sha256` isn't a content hash at all). Its
  // `finalAddress` is `foundAt` when the content was found there, else the address it was first found at.
  read(sha256: string, foundAt?: string): Promise<StoredPage | null>;
  // Keeps the original unless an entry for its content is there already, and records its final address as one the
  // content was found at either way.
  store(page: Omit<FetchedPage, "fetchedAt">, bytes: Uint8Array): Promise<void>;
  // What was fetched last from an address as linked, with the validators its server sent; null when nothing was, or
  // its content's entry is gone.
  latest(address: string): Promise<FetchedAddress | null>;
  // Records what an address held when it was fetched, replacing what it held before.
  remember(fetched: FetchedAddress): Promise<void>;
};

const originalFile = "original";
// A record of an address a content was found at.
const foundAtSchema = z.object({ address: z.string() });
// Written last: an entry is complete once it exists.
const metaFile = "meta.json";

export function createFetchedPagesStore(cacheDir: string): FetchedPagesStore {
  const root = join(cacheDir, "fetched");
  // The address index: one file per address, named by the address's hash.
  const addressesRoot = join(cacheDir, "fetched-addresses");
  const addressFile = (address: string): string => join(addressesRoot, `${sha256Of(address)}.json`);
  // Where a content was found: one file per address, each named by the address's hash and holding the address.
  const foundAtRoot = join(cacheDir, "fetched-found-at");
  const foundAtFile = (sha256: string, address: string): string =>
    join(foundAtRoot, sha256, `${sha256Of(address)}.json`);
  const isContentHash = (sha256: string): boolean => /^[0-9a-f]{64}$/.test(sha256);

  // Whether the content was found at the address: the entry's own final address, or one recorded since.
  const wasFoundAt = async (page: FetchedPage, address: string): Promise<boolean> => {
    if (page.finalAddress === address) return true;
    try {
      const found = foundAtSchema.parse(JSON.parse(await readFile(foundAtFile(page.sha256, address), "utf8")));
      return found.address === address;
    } catch {
      return false;
    }
  };
  // Records that the entry's content was found at the address too.
  const alsoFoundAt = async (page: FetchedPage, address: string): Promise<void> => {
    if (page.finalAddress === address) return;
    await mkdir(join(foundAtRoot, page.sha256), { recursive: true });
    await writeJsonAtomically(foundAtFile(page.sha256, address), { address });
  };

  // The entry's metadata, or null when the entry is missing, unfinished or damaged.
  const readMeta = async (sha256: string): Promise<FetchedPage | null> => {
    if (!isContentHash(sha256)) return null;
    try {
      const page = fetchedPageSchema.parse(JSON.parse(await readFile(join(root, sha256, metaFile), "utf8")));
      return page.sha256 === sha256 ? page : null;
    } catch {
      return null;
    }
  };

  return {
    has: async (sha256) => (await readMeta(sha256)) !== null,

    async latest(address) {
      let fetched: FetchedAddress;
      try {
        fetched = fetchedAddressSchema.parse(JSON.parse(await readFile(addressFile(address), "utf8")));
      } catch {
        return null;
      }
      return fetched.address === address && (await readMeta(fetched.sha256)) !== null ? fetched : null;
    },

    async remember(fetched) {
      await mkdir(addressesRoot, { recursive: true });
      await writeJsonAtomically(addressFile(fetched.address), fetchedAddressSchema.parse(fetched));
    },

    async read(sha256, foundAt) {
      const first = await readMeta(sha256);
      if (first === null) return null;
      const found = foundAt !== undefined && (await wasFoundAt(first, foundAt));
      const page = found ? { ...first, finalAddress: foundAt } : first;
      try {
        return { page, bytes: new Uint8Array(await readFile(join(root, sha256, originalFile))) };
      } catch {
        return null;
      }
    },

    // Built in a temp folder, then renamed into place, so a reader never sees half an entry.
    async store(fetched, bytes) {
      if (!isContentHash(fetched.sha256)) throw new Error(`${fetched.sha256} isn't a content hash.`);
      const first = await readMeta(fetched.sha256);
      if (first !== null) return alsoFoundAt(first, fetched.finalAddress);
      const folder = join(root, fetched.sha256);
      const temp = `${folder}.${randomUUID()}.tmp`;
      try {
        await mkdir(temp, { recursive: true });
        await writeFile(join(temp, originalFile), bytes);
        const page: FetchedPage = { ...fetched, fetchedAt: new Date().toISOString() };
        await writeFile(join(temp, metaFile), `${JSON.stringify(page, null, 2)}\n`);
        try {
          await renameWithRetries(temp, folder);
        } catch (error) {
          // Another crawl kept the same content first, which is fine.
          const kept = await readMeta(fetched.sha256);
          if (kept !== null) return alsoFoundAt(kept, fetched.finalAddress);
          // An unfinished entry left by a crash is in the way: replace it.
          await rm(folder, { recursive: true, force: true });
          try {
            await renameWithRetries(temp, folder);
          } catch {
            if ((await readMeta(fetched.sha256)) === null) throw error;
          }
        }
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    },
  };
}

function sha256Of(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
