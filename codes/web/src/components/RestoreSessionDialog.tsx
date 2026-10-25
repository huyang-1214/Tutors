import { useEffect, useState, type ReactElement } from "react";
import type { Mode, RestoreRequest, SessionListItem } from "../../../shared/schemas";
import { fetchRemovedSessions, restoreSession, problemOf } from "../api";
import { useStrings } from "../language";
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
  const { home, shell } = useStrings();
  const strings = home.restore;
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
      setProblem(problemOf(error, home.unreachable));
      setWorking(false);
    }
  };

  return (
    <Dialog title={strings.title} onCancel={onClose}>
      <button type="button" className="link-button dialog-close" title={shell.close} onClick={onClose}>
        ✕
      </button>
      <p>
        {strings.foldersBefore}
        <code>{sessionsRoot}</code>
        {strings.foldersAfter}
      </p>
      {removed === null && <p className="muted">{shell.loading}</p>}
      {removed === "failed" && <p className="problem">{strings.listFailed}</p>}
      {Array.isArray(removed) && removed.length === 0 && <p className="muted">{strings.none}</p>}
      {Array.isArray(removed) && removed.length > 0 && (
        <ul className="removed-sessions">
          {removed.map((item) => (
            <li key={item.id}>
              <span>
                📁 <strong>{item.title}</strong> · {localDate(item.updatedAt)} ·{" "}
                {strings.understood(item.understoodCount, item.ideaCount)}
              </span>
              <button
                type="button"
                className="link-button"
                disabled={working}
                onClick={() => void restore({ sessionId: item.id })}
              >
                {strings.restore}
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
          {strings.fromFolder}
          <span className="muted">{strings.fromFolderHint}</span>
        </label>
        <div className="restore-folder-row">
          <input
            id="restore-folder"
            className="text-input"
            placeholder={strings.folderPlaceholder}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          />
          <button type="submit" className="primary-button" disabled={working || folder.trim() === ""}>
            {strings.restore}
          </button>
        </div>
      </form>
      <p className="muted">{strings.copiedNote}</p>
      {problem !== null && <div className="problem">{problem}</div>}
    </Dialog>
  );
}
