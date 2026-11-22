// The Settings routes: app-wide, so like the Sessions folders routes they live outside the open folder's app.
import { Hono } from "hono";
import {
  modelInfoSchema,
  settingsChangeSchema,
  type ModelInfo,
  type ModelsUpdated,
  type Settings,
} from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { ModelListTimeoutError, type ClaudeRunner } from "../claude/runner";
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

  api.get("/api/settings", (c) => c.json(current()));

  // The saved Settings are written first, in one save, so a save that fails, or a Model or Effort the Model list
  // doesn't offer, leaves the Language as it was too.
  api.put("/api/settings", async (c) => {
    const { language, ...change } = settingsChangeSchema.parse(await c.req.json().catch(() => null));
    await settings.saveChange(change);
    if (language !== undefined) settings.setLanguage(language);
    return c.json(current());
  });

  // "Update models": lists the models the Claude login offers (no message is sent) and saves them as the Model list.
  // It waits behind no Session call, and a call already running keeps the Model it started with. A failed listing, or
  // one with no models, saves nothing and answers 502 with why, in the Language.
  api.post("/api/settings/models", async (c) => {
    const strings = stringsFor(settings.language()).server;
    let models: ModelInfo[];
    try {
      models = modelInfoSchema.array().parse(await runner.listModels());
    } catch (error) {
      if (error instanceof ModelListTimeoutError)
        return c.json({ error: strings.modelListTimedOut(error.seconds) }, 502);
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 502);
    }
    if (models.length === 0) return c.json({ error: strings.noModelsOffered }, 502);
    const notice = await settings.saveModelList(models);
    const answer: ModelsUpdated = { ...current(), ...(notice === undefined ? {} : { notice }) };
    return c.json(answer);
  });

  api.onError(answerError);

  return api;
}
