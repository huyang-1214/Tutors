// The Model and Effort resolution rule: which Model and Effort the app uses, given the ones the learner chose and the
// Model list. The Settings store, the Settings page and "Update models" all use this one rule, so a Model that's gone
// or an Effort the Model lacks never reaches a Claude call.
import type { Effort, ModelInfo, ModelList } from "./schemas";

// The Model list before the first "Update models": Opus 5.5 at high, what the app ran on before the Model was a
// Setting.
export const builtInModelList: ModelList = {
  updatedAt: null,
  models: [
    {
      value: "claude-opus-5-5",
      displayName: "Opus 5.5",
      description: "Claude Opus 5.5",
      supportsEffort: true,
      supportedEffortLevels: ["high"],
    },
  ],
};

// The Model as a row's `value`, and the Effort; an absent Effort means none is sent (the SDK's own default).
export type ModelChoice = { model: string; effort: Effort | undefined };

// The Model list's row for a Model value, or undefined when the list doesn't have it.
export function modelRowOf(models: readonly ModelInfo[], model: string | undefined): ModelInfo | undefined {
  return models.find(({ value }) => value === model);
}

// The Efforts a row supports: none for a Model without effort, or for no row at all.
export function effortsOf(row: ModelInfo | undefined): readonly Effort[] {
  return row?.supportsEffort === true ? row.supportedEffortLevels : [];
}

// The Model: the chosen one if the list offers it, else the list's default row (`value` "default"), else its first.
// The Effort: the chosen one if that Model supports it, else high if offered, else none; none for a Model without
// effort.
export function resolveModelChoice(chosen: Partial<ModelChoice>, models: readonly ModelInfo[]): ModelChoice {
  const row = modelRowOf(models, chosen.model) ?? modelRowOf(models, "default") ?? models[0];
  if (row === undefined) throw new Error("The Model list is empty.");
  return { model: row.value, effort: effortFor(row, chosen.effort) };
}

// The Effort a Model runs at, given the one chosen: the second half of the rule.
export function effortFor(row: ModelInfo, chosen: Effort | undefined): Effort | undefined {
  const offered = effortsOf(row);
  if (chosen !== undefined && offered.includes(chosen)) return chosen;
  return offered.includes("high") ? "high" : undefined;
}

// What a change of the Model, the Effort or both saves, given the saved choice and the Model list: nothing for neither,
// or null when the list doesn't offer the Model or the Model (the one changed to, else the one now) doesn't support the
// Effort. A Model on its own is saved with the Effort the rule gives it from the saved one, absent for none.
export function modelChangeOf(
  change: Partial<ModelChoice>,
  saved: Partial<ModelChoice>,
  models: readonly ModelInfo[],
): Partial<ModelChoice> | null {
  const { model, effort } = change;
  if (model === undefined && effort === undefined) return {};
  const row = modelRowOf(models, model ?? resolveModelChoice(saved, models).model);
  if (row === undefined) return null;
  if (effort === undefined) return { model: row.value, effort: effortFor(row, saved.effort) };
  if (!effortsOf(row).includes(effort)) return null;
  return model === undefined ? { effort } : { model, effort };
}

// What "Update models" saves with a new Model list, given the saved choice and the list before it: the Model and
// Effort resolved against the new list, each only if one was saved, so a Model or Effort never chosen keeps following
// the list. `switched` names the saved Model, by its display name in the list before (else its value), and the one it
// switched to, when the new list no longer offers it.
export function modelListChange(
  saved: Partial<ModelChoice>,
  before: readonly ModelInfo[],
  models: readonly ModelInfo[],
): { change: Partial<ModelChoice>; switched?: { from: string; to: string } } {
  const chosen = resolveModelChoice(saved, models);
  const change = {
    ...(saved.model === undefined ? {} : { model: chosen.model }),
    ...(saved.effort === undefined ? {} : { effort: chosen.effort }),
  };
  if (saved.model === undefined || saved.model === chosen.model) return { change };
  const displayName = (list: readonly ModelInfo[], model: string) => modelRowOf(list, model)?.displayName ?? model;
  return { change, switched: { from: displayName(before, saved.model), to: displayName(models, chosen.model) } };
}
