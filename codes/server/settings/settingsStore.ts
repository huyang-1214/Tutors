// The Settings store: the only reader and writer of the settings file. It reads the file once, at startup, holds the
// settings in memory and writes each change through a temp file, so a crash never leaves half a file. The Language is
// never saved: each launch starts in English, and a change lasts until the app is closed. The Quiz length, the Grill
// question formats, the Text size, the Model, the Effort and the Model list are saved.
import { readFileSync } from "node:fs";
import { builtInModelList, modelChangeOf, modelListChange, resolveModelChoice } from "../../shared/modelChoice";
import {
  defaultGrillFormats,
  defaultQuizLength,
  defaultTextSize,
  settingsFileSchema,
  type Effort,
  type Language,
  type ModelInfo,
  type ModelList,
  type ModelsUpdated,
  type QuestionFormat,
  type SettingsChange,
  type SettingsFile,
  type TextSize,
} from "../../shared/schemas";
import { SettingsChangeError } from "../errors";
import { errnoCode, writeJsonAtomically } from "../files";

// A change of the saved Settings, as PUT /api/settings takes it without the Language.
export type SavedSettingsChange = Omit<SettingsChange, "language">;

export type SettingsStore = {
  // A copy of the saved settings as they are now.
  read(): SettingsFile;
  // The Language now: read it when it is used, never keep it, as the learner may change it at any time.
  language(): Language;
  // Changes the Language until the app is closed; nothing is written.
  setLanguage(language: Language): void;
  // The Quiz length now, saved or the default: read it when it is used, never keep it, as the learner may change it.
  quizLength(): number;
  // The Grill question formats now, saved or the default: read them when each Round is built, never keep them.
  grillFormats(): QuestionFormat[];
  // The Text size now, saved or the default: read it when a saved Learn page's stylesheet is served.
  textSize(): TextSize;
  // The Model and the Effort now, the ones saved resolved against the Model list (shared/modelChoice.ts): read them
  // once as each Claude call starts, never keep them. An absent Effort means none is sent.
  model(): string;
  effort(): Effort | undefined;
  // The saved Model list, or the built-in one before the first "Update models".
  modelList(): ModelList;
  // Merges the change into the settings and writes the file whole; the settings change only once it is written.
  save(change: Partial<SettingsFile>): Promise<void>;
  // Saves a change of the Quiz length, the Grill question formats, the Text size, the Model and the Effort, in one
  // save (none when nothing changes). A Model or Effort the Model list doesn't offer refuses the whole change with a
  // SettingsChangeError, and nothing is saved. A Model on its own is saved with the Effort the fallback rule gives it.
  saveChange(change: SavedSettingsChange): Promise<void>;
  // Saves the models the Claude login offers as the Model list, updated now, with the Model and Effort resolved
  // against it, in one save. A Model or Effort never chosen stays unsaved, so it keeps following the list. Answers the
  // notice when the saved Model is no longer offered, and was switched.
  saveModelList(models: ModelInfo[]): Promise<ModelsUpdated["notice"]>;
};

export function createSettingsStore(settingsFile: string): SettingsStore {
  let settings = readSettings(settingsFile);
  let language: Language = "en";
  // Saves one at a time, each merged into the one before, so no save ever writes over another's change.
  let saving = Promise.resolve();
  const save = async (change: Partial<SettingsFile>): Promise<void> => {
    const next = { ...settings, ...change };
    await writeJsonAtomically(settingsFile, next);
    settings = next;
  };
  const modelList = (): ModelList => structuredClone(settings.modelList ?? builtInModelList);
  const modelChoice = () => resolveModelChoice(settings, modelList().models);
  const queued = (change: Partial<SettingsFile>): Promise<void> => {
    const done = saving.then(() => save(change));
    saving = done.then(
      () => {},
      () => {},
    );
    return done;
  };
  return {
    read: () => structuredClone(settings),
    language: () => language,
    setLanguage(next) {
      language = next;
    },
    quizLength: () => settings.quizLength ?? defaultQuizLength,
    grillFormats: () => [...(settings.grillFormats ?? defaultGrillFormats)],
    textSize: () => settings.textSize ?? defaultTextSize,
    model: () => modelChoice().model,
    effort: () => modelChoice().effort,
    modelList,
    save: queued,
    async saveChange({ model, effort, ...rest }) {
      const chosen = modelChangeOf({ model, effort }, settings, modelList().models);
      if (chosen === null) throw new SettingsChangeError();
      const change = { ...rest, ...chosen };
      if (Object.keys(change).length > 0) await queued(change);
    },
    async saveModelList(models) {
      const { change, switched } = modelListChange(settings, modelList().models, models);
      await queued({ modelList: { updatedAt: new Date().toISOString(), models }, ...change });
      return switched;
    },
  };
}

// The settings object, or an empty one when the file is missing or isn't a JSON object. A known setting that doesn't
// fit is dropped alone, so the defaults stand in for it and every other key is kept.
function readSettings(settingsFile: string): SettingsFile {
  let text: string;
  try {
    text = readFileSync(settingsFile, "utf8");
  } catch (error) {
    if (errnoCode(error) === "ENOENT") return {};
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    console.error(`${settingsFile} isn't JSON, so the default settings are used:`, error);
    return {};
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    console.error(`${settingsFile} isn't a JSON object, so the default settings are used.`);
    return {};
  }
  const settings: Record<string, unknown> = { ...json };
  for (const [key, schema] of Object.entries(settingsFileSchema.shape)) {
    if (!schema.safeParse(settings[key]).success) {
      console.error(`${settingsFile} has an unusable ${key}, so its default is used.`);
      delete settings[key];
    }
  }
  return settingsFileSchema.parse(settings);
}
