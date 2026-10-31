// The Sessions folders routes: not about one Session, so they live outside /api/sessions/ and outside the open
// folder's app, which a change rebuilds.
import { Hono } from "hono";
import { sessionsFolderChangeSchema, type PickedFolder, type SessionsFolders } from "../../shared/schemas";
import type { FolderPicker, SessionsFolderControl } from "../settings/sessionsFolders";
import { answerError } from "./routes";

export function createSessionsFolderRoutes(control: SessionsFolderControl, picker: FolderPicker): Hono {
  const api = new Hono();

  api.post("/api/sessions-folders", async (c) => {
    const change = sessionsFolderChangeSchema.parse(await c.req.json().catch(() => null));
    return c.json((await control.change(change)) satisfies SessionsFolders);
  });

  api.post("/api/sessions-folders/browse", async (c) => {
    control.refuseIfLocked();
    return c.json({ folder: await picker.pickFolder("Choose a folder to keep Sessions in") } satisfies PickedFolder);
  });

  api.onError(answerError);

  return api;
}
