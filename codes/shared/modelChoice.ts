// The Model and Effort resolution rule: which Model and Effort the app uses, given the ones the learner chose and the
// Model list. The Settings store, the Settings page and "Update models" all use this one rule, so a Model that's gone
// or an Effort the Model lacks never reaches a Claude call.
import type { Effort, ModelInfo, ModelList } from "./schemas";

// The Model list before the first "Update models": Opus 5.5 at high, what the app ran on before the Model was a Setting.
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

// The Model: the chosen one if the list offers it, else the list's default row (`value` "default"), else its first.
// The Effort: the chosen one if that Model supports it, else high if offered, else none; none for a Model without
// effort.
export function resolveModelChoice(chosen: Partial<ModelChoice>, models: readonly ModelInfo[]): ModelChoice {
  const row =
    models.find(({ value }) => value === chosen.model) ?? models.find(({ value }) => value === "default") ?? models[0];
  if (row === undefined) throw new Error("The Model list is empty.");
  return { model: row.value, effort: effortFor(row, chosen.effort) };
}

// The Effort a Model runs at, given the one chosen: the second half of the rule.
export function effortFor(row: ModelInfo, chosen: Effort | undefined): Effort | undefined {
  if (!row.supportsEffort) return undefined;
  const offered = row.supportedEffortLevels;
  if (chosen !== undefined && offered.includes(chosen)) return chosen;
  return offered.includes("high") ? "high" : undefined;
}
