// The Page set API: saving found pages to a folder the learner picks, the folder picker for it, and opening a Page
// set's folder in Explorer. A Page set belongs to no Session, so like the crawl routes these live outside the open
// folder's app: they are answered while Claude is working, and never fetch.
import { Hono } from "hono";
import { pageSetFolderSchema, pageSetSaveSchema, type PageSetSaved, type PickedFolder } from "../../shared/schemas";
import type { FolderOpener } from "../folderOpener";
import type { FolderPicker } from "../settings/sessionsFolders";
import type { PageSetStore } from "../web/pageSetStore";
import { answerError } from "./routes";

export function createPageSetRoutes(store: PageSetStore, picker: FolderPicker, opener: FolderOpener): Hono {
  const api = new Hono();

  api.post("/api/page-sets/save", async (c) => {
    const { folder, webLinks, items } = pageSetSaveSchema.parse(await c.req.json().catch(() => null));
    return c.json((await store.save(folder, { webLinks, pages: items })) satisfies PageSetSaved);
  });

  api.post("/api/page-sets/browse", async (c) =>
    c.json({ folder: await picker.pickFolder("Choose a folder for the Page set") } satisfies PickedFolder),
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
