import { useState, type ReactElement } from "react";
import { ApiError, deleteSession } from "../api";
import { Dialog } from "./Dialog";

// "🗑 delete" on the home: asks whether the Session's folder goes too. Keeping it (the default) only hides the
// Session, which ↺ Restore brings back; deleting it can't be undone.
export function DeleteSessionDialog({
  session,
  sessionsRoot,
  onCancel,
  onDeleted,
}: {
  session: { id: string; title: string };
  sessionsRoot: string;
  onCancel: () => void;
  onDeleted: () => void;
}): ReactElement {
  const [deleteFolder, setDeleteFolder] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async (): Promise<void> => {
    setWorking(true);
    setProblem(null);
    try {
      await deleteSession(session.id, deleteFolder);
      onDeleted();
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "Couldn't reach the server.");
      setWorking(false);
    }
  };

  return (
    <Dialog title={`Delete “${session.title}”?`} onCancel={onCancel}>
      <p>
        Also delete the session folder <code>{`${sessionsRoot}\\${session.id}\\`}</code>?
      </p>
      <div className="delete-choices">
        <label>
          <input type="radio" name="delete-folder" checked={!deleteFolder} onChange={() => setDeleteFolder(false)} />
          <strong>No, keep the folder.</strong> The session leaves the list; ↺ Restore brings it back with all its
          progress.
        </label>
        <label>
          <input type="radio" name="delete-folder" checked={deleteFolder} onChange={() => setDeleteFolder(true)} />
          <strong>Yes, delete the folder</strong> and every file in it (copied documents, converted files, answers,
          summary) plus its Claude conversation. <span className="problem">This can't be undone.</span>
        </label>
      </div>
      <p className="muted">Your original files and the conversion cache are never touched.</p>
      {problem !== null && <div className="problem">{problem}</div>}
      <div className="dialog-actions">
        <button type="button" className="link-button" autoFocus onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="danger-button" disabled={working} onClick={() => void confirm()}>
          {deleteFolder ? "🗑 Delete folder and session" : "Remove from list"}
        </button>
      </div>
    </Dialog>
  );
}
