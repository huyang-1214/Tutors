// The Grill home's lists: "▶ Continue" for each Session in progress, then Recent sessions and damaged folders.
import type { ReactElement } from "react";
import type { HomeData, SessionListItem } from "../../../shared/schemas";
import { copyPagePath, navigate, sessionPagePath } from "../router";

export function HomeLists({ home }: { home: HomeData }): ReactElement {
  // Only Sessions with Grill among their Modes belong on the Grill home.
  const sessions = home.sessions.filter(({ modes }) => modes.includes("grill"));
  const inProgress = sessions.filter(({ stage }) => stage !== "finished");
  return (
    <>
      {inProgress.length > 0 && (
        <section className="continue-sessions">
          {inProgress.map((item) => (
            <button
              key={item.id}
              type="button"
              className="continue-button"
              onClick={() => navigate(sessionPagePath(item.id))}
            >
              ▶ Continue <strong>{item.title}</strong>
              <span className="muted"> · {progressText(item)}</span>
            </button>
          ))}
        </section>
      )}
      <section className="recent-sessions">
        <h2>Recent sessions</h2>
        {sessions.length === 0 && home.damagedFolders.length === 0 && <p className="muted">No sessions yet.</p>}
        <ul>
          {sessions.map((item) => (
            <li key={item.id}>
              <button type="button" className="link-button" onClick={() => navigate(sessionPagePath(item.id))}>
                {item.title}
              </button>
              <span className="muted"> · {localDate(item.updatedAt)} · </span>
              <span className="tag">{stageChip(item)}</span>
              <span className="muted"> · {progressText(item)} · </span>
              <button type="button" className="link-button" onClick={() => navigate(copyPagePath(item.id))}>
                ⧉ copy
              </button>
            </li>
          ))}
          {home.damagedFolders.map(({ folder, problem }) => (
            <li key={folder} className="problem">
              ⚠ <strong>{folder}</strong> damaged: {problem}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function stageChip({ stage }: SessionListItem): string {
  if (stage === "reading") return "Reading";
  return stage === "finished" ? "Finished" : "In progress";
}

// "Reading documents" until the Briefing, then Grill's part. Learn's part joins with the Learn spec.
function progressText(item: SessionListItem): string {
  if (item.stage === "reading") return "Reading documents";
  if (item.stage === "briefing") return "Grill: Briefing";
  return `Grill Round ${item.roundCount} · ${item.understoodCount}/${item.ideaCount} understood`;
}

// YYYY-MM-DD in the learner's own time zone.
function localDate(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
