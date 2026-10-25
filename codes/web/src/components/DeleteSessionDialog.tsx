import { useState, type ReactElement } from "react";
import { deleteSession, problemOf } from "../api";
import { useStrings } from "../language";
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
  const { home, shell } = useStrings();
  const strings = home.delete;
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
      setProblem(problemOf(error, home.unreachable));
      setWorking(false);
    }
  };

  return (
    <Dialog title={strings.title(session.title)} onCancel={onCancel}>
      <p>
        {strings.alsoFolderBefore}
        <code>{`${sessionsRoot}\\${session.id}\\`}</code>
        {strings.alsoFolderAfter}
      </p>
      <div className="delete-choices">
        <label>
          <input type="radio" name="delete-folder" checked={!deleteFolder} onChange={() => setDeleteFolder(false)} />
          <strong>{strings.keep}</strong>
          {strings.keepDetail}
        </label>
        <label>
          <input type="radio" name="delete-folder" checked={deleteFolder} onChange={() => setDeleteFolder(true)} />
          <strong>{strings.deleteFolder}</strong>
          {strings.deleteFolderDetail}
          <span className="problem">{strings.cantUndo}</span>
        </label>
      </div>
      <p className="muted">{strings.originalsSafe}</p>
      {problem !== null && <div className="problem">{problem}</div>}
      <div className="dialog-actions">
        <button type="button" className="link-button" autoFocus onClick={onCancel}>
          {shell.cancel}
        </button>
        <button type="button" className="danger-button" disabled={working} onClick={() => void confirm()}>
          {deleteFolder ? strings.deleteFolderButton : strings.removeButton}
        </button>
      </div>
    </Dialog>
  );
}
