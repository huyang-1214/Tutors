import { useEffect, useState, type ReactElement } from "react";
import type { Mode, RestoreRequest, SessionListItem } from "../../../shared/schemas";
import { fetchRemovedSessions, restoreSession, problemOf } from "../api";
import { localDate } from "../localDate";
import { navigate, sessionPagePath } from "../router";
import { Dialog } from "./Dialog";

// "↺ Restore" on the home: the removed Sessions to bring back, or a Session folder to copy in from elsewhere (a
// backup, say). A restored Session opens at once, in the home's Mode.
export function RestoreSessionDialog({
  mode,
  sessionsRoot,
  onClose,
}: {
  mode: Mode;
  sessionsRoot: string;
  onClose: () => void;
}): ReactElement {
  // Null while loading, or "failed" when the list couldn't be loaded.
  const [removed, setRemoved] = useState<SessionListItem[] | "failed" | null>(null);
  const [folder, setFolder] = useState("");
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchRemovedSessions().then(
      (sessions) => current && setRemoved(sessions),
      () => current && setRemoved("failed"),
    );
    return () => {
      current = false;
    };
  }, []);

  const restore = async (request: RestoreRequest): Promise<void> => {
    setWorking(true);
    setProblem(null);
    try {
      const view = await restoreSession(request);
      navigate(sessionPagePath(view.session.id, mode));
    } catch (error) {
      setProblem(problemOf(error, "Couldn't reach the server."));
      setWorking(false);
    }
  };

  return (
    <Dialog title="↺ Restore a session" onCancel={onClose}>
      <button type="button" className="link-button dialog-close" title="Close" onClick={onClose}>
        ✕
      </button>
      <p>
        Session folders in <code>{sessionsRoot}</code> that aren't in the list:
      </p>
      {removed === null && <p className="muted">Loading…</p>}
      {removed === "failed" && <p className="problem">Couldn't list the removed sessions.</p>}
      {Array.isArray(removed) && removed.length === 0 && (
        <p className="muted">None. Deleted folders can't be restored.</p>
      )}
      {Array.isArray(removed) && removed.length > 0 && (
        <ul className="removed-sessions">
          {removed.map((item) => (
            <li key={item.id}>
              <span>
                📁 <strong>{item.title}</strong> · {localDate(item.updatedAt)} · {item.understoodCount}/{item.ideaCount}{" "}
                understood
              </span>
              <button
                type="button"
                className="link-button"
                disabled={working}
                onClick={() => void restore({ sessionId: item.id })}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="restore-from-folder"
        onSubmit={(event) => {
          event.preventDefault();
          void restore({ externalFolder: folder.trim() });
        }}
      >
        <label htmlFor="restore-folder">
          Or restore from another folder<span className="muted"> · e.g. a backup</span>
        </label>
        <div className="restore-folder-row">
          <input
            id="restore-folder"
            className="text-input"
            placeholder="D:\backup\Media granularity"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          />
          <button type="submit" className="primary-button" disabled={working || folder.trim() === ""}>
            Restore
          </button>
        </div>
      </form>
      <p className="muted">It is copied into the sessions folder and continues in a fresh Claude conversation.</p>
      {problem !== null && <div className="problem">{problem}</div>}
    </Dialog>
  );
}
