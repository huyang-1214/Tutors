// The Settings routes: app-wide, so like the Sessions folders routes they live outside the open folder's app.
import { Hono } from "hono";
import { effortFor } from "../../shared/modelChoice";
import { settingsChangeSchema, type Effort, type Settings, type SettingsFile } from "../../shared/schemas";
import type { SettingsStore } from "../settings/settingsStore";
import { answerError } from "./routes";

export function createSettingsRoutes(settings: SettingsStore): Hono {
  const api = new Hono();
  const current = (): Settings => ({
    language: settings.language(),
    quizLength: settings.quizLength(),
    grillFormats: settings.grillFormats(),
    textSize: settings.textSize(),
    model: settings.model(),
    effort: settings.effort(),
    modelList: settings.modelList(),
  });

  // What a change of the Model, the Effort or both saves, or null when the Model list doesn't offer the Model or the
  // Model doesn't support the Effort. A Model on its own is saved with the Effort the fallback rule gives it.
  const modelChange = (
    model: string | undefined,
    effort: Effort | undefined,
  ): Pick<SettingsFile, "model" | "effort"> | null => {
    if (model === undefined && effort === undefined) return {};
    const row = settings.modelList().models.find(({ value }) => value === (model ?? settings.model()));
    if (row === undefined) return null;
    if (effort === undefined) return { model: row.value, effort: effortFor(row, settings.read().effort) };
    if (!row.supportsEffort || !row.supportedEffortLevels.includes(effort)) return null;
    return model === undefined ? { effort } : { model, effort };
  };

  api.get("/api/settings", (c) => c.json(current()));

  // The saved Settings (the Quiz length, the Grill question formats, the Text size, the Model and the Effort) are
  // written first, in one save, so a save that fails leaves the Language as it was too. A Model or Effort the list
  // doesn't offer refuses the whole change.
  api.put("/api/settings", async (c) => {
    const { language, model, effort, ...rest } = settingsChangeSchema.parse(await c.req.json().catch(() => null));
    const chosen = modelChange(model, effort);
    if (chosen === null) return c.json({ error: "Invalid request." }, 400);
    const saved = { ...rest, ...chosen };
    if (Object.keys(saved).length > 0) await settings.save(saved);
    if (language !== undefined) settings.setLanguage(language);
    return c.json(current());
  });

  api.onError(answerError);

  return api;
}
