import type { ReactElement } from "react";
import type { Level, Verdict } from "../../../shared/schemas";
import { useStrings } from "../language";

export function VerdictBadge({ verdict }: { verdict: Verdict }): ReactElement {
  const { verdictNames } = useStrings().labels;
  return <span className={`verdict-badge verdict-${verdict}`}>{verdictNames[verdict]}</span>;
}

export function LevelTag({ level }: { level: Level }): ReactElement {
  const { levelNames } = useStrings().labels;
  return <span className={`level-tag level-${level}`}>{levelNames[level]}</span>;
}

// Four steps, filled up to the Level.
export function LevelBar({ level }: { level: Level }): ReactElement {
  const { labels, shell } = useStrings();
  return (
    <span className="level-bar" title={shell.levelBarTitle(level, labels.levelNames[level])}>
      {([1, 2, 3, 4] as const).map((step) => (
        <span key={step} className={step <= level ? "level-step filled" : "level-step"} />
      ))}
    </span>
  );
}
