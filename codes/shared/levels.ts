// The four Levels of a Question, by name, and how Statuses are shown.
import type { IdeaStatus, Level } from "./schemas";

// The English names, as Claude's prompts and the English labels give them.
export const levelNames: Record<Level, string> = { 1: "Warm-up", 2: "Explain", 3: "Apply", 4: "Grill" };

export const statusIcons: Record<IdeaStatus, string> = {
  understood: "✅",
  partial: "🟡",
  missed: "❌",
  unseen: "⬜",
};
