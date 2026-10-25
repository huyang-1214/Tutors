// The Settings store: the only reader and writer of the settings file. It reads the file once, at startup, holds the
// settings in memory and writes each change through a temp file, so a crash never leaves half a file.
import { readFileSync } from "node:fs";
import { z } from "zod";
import { languageSchema, type Language } from "../../shared/schemas";
import { errnoCode, writeJsonAtomically } from "../files";

// settings.json: other keys are kept as they are, so a newer app's settings survive this one saving.
const settingsFileSchema = z.looseObject({
  sessionsFolders: z.array(z.string()).optional(),
  currentSessionsFolder: z.string().optional(),
  language: languageSchema.optional(),
});
export type SettingsFile = z.infer<typeof settingsFileSchema>;

export type SettingsStore = {
  // A copy of the settings as they are now.
  read(): SettingsFile;
  // The Language now: read it when it is used, never keep it, as the learner may change it at any time.
  language(): Language;
  // Merges the change into the settings and writes the file whole; the settings change only once it is written.
  save(change: Partial<SettingsFile>): Promise<void>;
};

export function createSettingsStore(settingsFile: string): SettingsStore {
  let settings = readSettings(settingsFile);
  // Saves one at a time, each merged into the one before, so no save ever writes over another's change.
  let saving = Promise.resolve();
  const save = async (change: Partial<SettingsFile>): Promise<void> => {
    const next = { ...settings, ...change };
    await writeJsonAtomically(settingsFile, next);
    settings = next;
  };
  return {
    read: () => structuredClone(settings),
    language: () => settings.language ?? "en",
    save(change) {
      const done = saving.then(() => save(change));
      saving = done.then(
        () => {},
        () => {},
      );
      return done;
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
