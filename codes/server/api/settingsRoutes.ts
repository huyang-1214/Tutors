// The Settings routes: app-wide, so like the Sessions folders routes they live outside the open folder's app.
import { Hono } from "hono";
import { effortFor, resolveModelChoice } from "../../shared/modelChoice";
import {
  modelInfoSchema,
  settingsChangeSchema,
  type Effort,
  type ModelInfo,
  type ModelsUpdated,
  type Settings,
  type SettingsFile,
} from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import type { ClaudeRunner } from "../claude/runner";
import type { SettingsStore } from "../settings/settingsStore";
import { answerError } from "./routes";

export function createSettingsRoutes(settings: SettingsStore, runner: Pick<ClaudeRunner, "listModels">): Hono {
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

  // "Update models": lists the models the Claude login offers (no message is sent) and saves them as the Model list,
  // with the Model and Effort resolved against it, in one save. It waits behind no Session call, and a call already
  // running keeps the Model it started with. A saved Model the login no longer offers is switched, with a notice; a
  // Model or Effort never chosen stays unsaved, so it keeps following the list. A failed listing saves nothing.
  api.post("/api/settings/models", async (c) => {
    let models: ModelInfo[];
    try {
      models = modelInfoSchema.array().parse(await runner.listModels());
      if (models.length === 0) throw new Error(stringsFor(settings.language()).server.noModelsOffered);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 502);
    }
    const saved = settings.read();
    const before = settings.modelList().models;
    const chosen = resolveModelChoice(saved, models);
    await settings.save({
      modelList: { updatedAt: new Date().toISOString(), models },
      ...(saved.model === undefined ? {} : { model: chosen.model }),
      ...(saved.effort === undefined ? {} : { effort: chosen.effort }),
    });
    const answer: ModelsUpdated = current();
    if (saved.model !== undefined && saved.model !== chosen.model) {
      answer.notice = { from: displayNameOf(before, saved.model), to: displayNameOf(models, chosen.model) };
    }
    return c.json(answer);
  });

  api.onError(answerError);

  return api;
}

// A Model's display name in a Model list, or its value when the list doesn't have it.
function displayNameOf(models: readonly ModelInfo[], model: string): string {
  return models.find(({ value }) => value === model)?.displayName ?? model;
}
