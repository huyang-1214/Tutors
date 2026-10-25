// The Grill home's lists: "▶ Continue" for each Session in progress, then Recent sessions and damaged folders, with
// Delete on each row and Restore beside the heading.
import { useState, type ReactElement } from "react";
import type { HomeData, SessionListItem } from "../../../shared/schemas";
import { localDate } from "../localDate";
import { copyPagePath, navigate, sessionPagePath } from "../router";
import { DeleteSessionDialog } from "./DeleteSessionDialog";
import { RestoreSessionDialog } from "./RestoreSessionDialog";

// `onChanged` reloads the home once a Session is deleted.
export function HomeLists({ home, onChanged = () => {} }: { home: HomeData; onChanged?: () => void }): ReactElement {
  const [deleting, setDeleting] = useState<SessionListItem | null>(null);
  const [restoring, setRestoring] = useState(false);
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
        <div className="recent-sessions-heading">
          <h2>Recent sessions</h2>
          <button type="button" className="link-button" onClick={() => setRestoring(true)}>
            ↺ Restore
          </button>
        </div>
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
              <span className="muted"> · </span>
              <button type="button" className="link-button" onClick={() => setDeleting(item)}>
                🗑 delete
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
      {deleting !== null && (
        <DeleteSessionDialog
          session={deleting}
          sessionsRoot={home.sessionsRoot}
          onCancel={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            onChanged();
          }}
        />
      )}
      {restoring && <RestoreSessionDialog sessionsRoot={home.sessionsRoot} onClose={() => setRestoring(false)} />}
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
