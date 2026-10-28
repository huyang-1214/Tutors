// The Settings routes: app-wide, so like the Sessions folders routes they live outside the open folder's app.
import { Hono } from "hono";
import { settingsChangeSchema, type Settings } from "../../shared/schemas";
import type { SettingsStore } from "../settings/settingsStore";
import { answerError } from "./routes";

export function createSettingsRoutes(settings: SettingsStore): Hono {
  const api = new Hono();
  const current = (): Settings => ({
    language: settings.language(),
    quizLength: settings.quizLength(),
    grillFormats: settings.grillFormats(),
    textSize: settings.textSize(),
  });

  api.get("/api/settings", (c) => c.json(current()));

  // The saved Settings (the Quiz length, the Grill question formats, the Text size) are written first, in one save, so a save that
  // fails leaves the Language as it was too.
  api.put("/api/settings", async (c) => {
    const { language, ...saved } = settingsChangeSchema.parse(await c.req.json().catch(() => null));
    if (Object.keys(saved).length > 0) await settings.save(saved);
    if (language !== undefined) settings.setLanguage(language);
    return c.json(current());
  });

  api.onError(answerError);

  return api;
}
