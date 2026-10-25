// A Mode's home lists: "▶ Continue" for each Session in progress in this Mode, a picker to bring a Session begun in
// the other Mode into this one, then Recent sessions and damaged folders, with Delete on each row and Restore beside
// the heading.
import { useState, type ReactElement } from "react";
import type { HomeData, Mode, SessionListItem } from "../../../shared/schemas";
import { localDate } from "../localDate";
import { copyPagePath, navigate, sessionPagePath } from "../router";
import { DeleteSessionDialog } from "./DeleteSessionDialog";
import { RestoreSessionDialog } from "./RestoreSessionDialog";

// `onChanged` reloads the home once a Session is deleted. A Copy's home (`copying`) offers no picker.
export function HomeLists({
  mode,
  home,
  copying = false,
  onChanged = () => {},
}: {
  mode: Mode;
  home: HomeData;
  copying?: boolean;
  onChanged?: () => void;
}): ReactElement {
  const [deleting, setDeleting] = useState<SessionListItem | null>(null);
  const [restoring, setRestoring] = useState(false);
  // A home lists the Sessions this Mode has started, or that were made in it until a Mode starts.
  const sessions = home.sessions.filter(({ modes }) => modes.includes(mode));
  const others = home.sessions.filter(({ modes }) => !modes.includes(mode));
  const inProgress = sessions.filter((item) => !isFinishedIn(mode, item));
  return (
    <>
      {!copying && others.length > 0 && <OtherModePicker mode={mode} sessions={others} />}
      {inProgress.length > 0 && (
        <section className="continue-sessions">
          {inProgress.map((item) => (
            <button
              key={item.id}
              type="button"
              className="continue-button"
              onClick={() => navigate(sessionPagePath(item.id, mode))}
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
              <button type="button" className="link-button" onClick={() => navigate(sessionPagePath(item.id, mode))}>
                {item.title}
              </button>
              <span className="muted"> · {localDate(item.updatedAt)} · </span>
              <span className="tag">{stageChip(mode, item)}</span>
              <span className="muted"> · {progressText(item)} · </span>
              <button type="button" className="link-button" onClick={() => navigate(copyPagePath(item.id, mode))}>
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
      {restoring && (
        <RestoreSessionDialog mode={mode} sessionsRoot={home.sessionsRoot} onClose={() => setRestoring(false)} />
      )}
    </>
  );
}

// "Or learn a session you began in Grill" (or the other way round): opening one in this Mode starts the Mode on it.
function OtherModePicker({ mode, sessions }: { mode: Mode; sessions: SessionListItem[] }): ReactElement {
  const [chosen, setChosen] = useState(sessions[0]?.id ?? "");
  const label = mode === "learn" ? "Or learn a session you began in Grill" : "Or grill a session you began in Learn";
  return (
    <section className="other-mode-picker">
      <label>
        {label}
        <select className="text-input" value={chosen} onChange={(event) => setChosen(event.target.value)}>
          {sessions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title} · {progressText(item)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="primary-button"
        disabled={chosen === ""}
        onClick={() => navigate(sessionPagePath(chosen, mode))}
      >
        {mode === "learn" ? "📘 Start Learn" : "🔥 Start Grill"}
      </button>
    </section>
  );
}

function isFinishedIn(mode: Mode, item: SessionListItem): boolean {
  return mode === "grill" ? item.stage === "finished" : item.learnStage === "finished";
}

function stageChip(mode: Mode, item: SessionListItem): string {
  if (isFinishedIn(mode, item)) return "Finished";
  return item.stage === "reading" ? "Reading" : "In progress";
}

// "Reading documents" until the Briefing, then each started Mode's part: Learn's, then Grill's.
function progressText(item: SessionListItem): string {
  if (item.stage === "reading") return "Reading documents";
  const parts: string[] = [];
  if (item.learnStage === "briefing") parts.push("Learn: Briefing");
  else if (item.learnStage !== undefined) {
    parts.push(`Learn ${item.lessonsDoneCount}/${item.ideaCount} lessons`);
    if (item.learnStage === "finished") parts.push("finished");
  }
  if (item.modes.includes("grill")) {
    parts.push(
      item.stage === "briefing"
        ? "Grill: Briefing"
        : `Grill Round ${item.roundCount} · ${item.understoodCount}/${item.ideaCount} understood`,
    );
  }
  return parts.join(" · ");
}
