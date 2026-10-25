// The Settings routes: app-wide, so like the Sessions folders routes they live outside the open folder's app.
import { Hono } from "hono";
import { settingsSchema, type Settings } from "../../shared/schemas";
import type { SettingsStore } from "../settings/settingsStore";
import { answerError } from "./routes";

export function createSettingsRoutes(settings: SettingsStore): Hono {
  const api = new Hono();

  api.get("/api/settings", (c) => c.json({ language: settings.language() } satisfies Settings));

  api.put("/api/settings", async (c) => {
    const { language } = settingsSchema.parse(await c.req.json().catch(() => null));
    await settings.save({ language });
    return c.json({ language: settings.language() } satisfies Settings);
  });

  api.onError(answerError);

  return api;
}
