// The Page set API: saving found pages to a folder the learner picks, opening a Page set to add its pages to a new
// Session, the folder picker for both, and opening a Page set's folder in Explorer. A Page set belongs to no Session,
// so like the crawl routes these live outside the open folder's app: they are answered while Claude is working, and
// never fetch.
import { Hono } from "hono";
import {
  pageSetFolderSchema,
  pageSetSaveSchema,
  type Language,
  type PageSetOpened,
  type PageSetSaved,
  type PickedFolder,
} from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import type { FolderOpener } from "../folderOpener";
import type { FolderPicker } from "../settings/sessionsFolders";
import type { PageSetStore } from "../web/pageSetStore";
import { answerError } from "./routes";

export function createPageSetRoutes(
  store: PageSetStore,
  picker: FolderPicker,
  opener: FolderOpener,
  language: () => Language,
): Hono {
  const api = new Hono();

  api.post("/api/page-sets/save", async (c) => {
    const { folder, webLinks, items } = pageSetSaveSchema.parse(await c.req.json().catch(() => null));
    return c.json((await store.save(folder, { webLinks, pages: items })) satisfies PageSetSaved);
  });

  // Puts a Page set's pages into the fetched-pages store and lists them, for "📂 Add a Page set…".
  api.post("/api/page-sets/open", async (c) => {
    const { folder } = pageSetFolderSchema.parse(await c.req.json().catch(() => null));
    return c.json((await store.open(folder)) satisfies PageSetOpened);
  });

  api.post("/api/page-sets/browse", async (c) =>
    c.json({
      folder: await picker.pickFolder(stringsFor(language()).server.folderPicker.pageSet),
    } satisfies PickedFolder),
  );

  // Only a Page set's folder is opened: Explorer would run a program given in its place.
  api.post("/api/page-sets/reveal", async (c) => {
    const { folder } = pageSetFolderSchema.parse(await c.req.json().catch(() => null));
    await opener.open(await store.locate(folder));
    return c.body(null, 204);
  });

  api.onError(answerError);

  return api;
}
