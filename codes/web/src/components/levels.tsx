import type { ReactElement } from "react";
import { levelNames } from "../../../shared/levels";
import type { IdeaStatus, Level, Verdict } from "../../../shared/schemas";

export const statusIcons: Record<IdeaStatus, string> = {
  understood: "✅",
  partial: "🟡",
  missed: "❌",
  unseen: "⬜",
};

const verdictLabels: Record<Verdict, string> = {
  correct: "Correct",
  partial: "Partly right",
  wrong: "Not quite",
  "gave-up": "Gave up",
};

export function VerdictBadge({ verdict }: { verdict: Verdict }): ReactElement {
  return <span className={`verdict-badge verdict-${verdict}`}>{verdictLabels[verdict]}</span>;
}

export function LevelTag({ level }: { level: Level }): ReactElement {
  return <span className={`level-tag level-${level}`}>{levelNames[level]}</span>;
}

// Four steps, filled up to the Level.
export function LevelBar({ level }: { level: Level }): ReactElement {
  return (
    <span className="level-bar" title={`Level ${level}: ${levelNames[level]}`}>
      {([1, 2, 3, 4] as const).map((step) => (
        <span key={step} className={step <= level ? "level-step filled" : "level-step"} />
      ))}
    </span>
  );
}
