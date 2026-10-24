import type { ReactElement } from "react";
import { levelNames } from "../../../shared/levels";
import type { IdeaStatus, Level } from "../../../shared/schemas";

export const statusIcons: Record<IdeaStatus, string> = {
  understood: "✅",
  partial: "🟡",
  missed: "❌",
  unseen: "⬜",
};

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
