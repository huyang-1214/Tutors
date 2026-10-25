// The four Levels of a Question, by name, and how Statuses and Verdicts are shown.
import type { IdeaStatus, Level, Verdict } from "./schemas";

export const levelNames: Record<Level, string> = { 1: "Warm-up", 2: "Explain", 3: "Apply", 4: "Grill" };

export const statusIcons: Record<IdeaStatus, string> = {
  understood: "✅",
  partial: "🟡",
  missed: "❌",
  unseen: "⬜",
};

export const verdictLabels: Record<Verdict, string> = {
  correct: "Correct",
  partial: "Partly right",
  wrong: "Not quite",
  "gave-up": "Gave up",
};
