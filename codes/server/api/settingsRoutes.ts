// The Settings routes: app-wide, so like the Sessions folders routes they live outside the open folder's app.
import { Hono } from "hono";
import { settingsChangeSchema, type Settings } from "../../shared/schemas";
import type { SettingsStore } from "../settings/settingsStore";
import { answerError } from "./routes";

export function createSettingsRoutes(settings: SettingsStore): Hono {
  const api = new Hono();
  const current = (): Settings => ({ language: settings.language(), quizLength: settings.quizLength() });

  api.get("/api/settings", (c) => c.json(current()));

  // The Quiz length is saved first, so a save that fails leaves the Language as it was too.
  api.put("/api/settings", async (c) => {
    const { language, quizLength } = settingsChangeSchema.parse(await c.req.json().catch(() => null));
    if (quizLength !== undefined) await settings.save({ quizLength });
    if (language !== undefined) settings.setLanguage(language);
    return c.json(current());
  });

  api.onError(answerError);

  return api;
}
