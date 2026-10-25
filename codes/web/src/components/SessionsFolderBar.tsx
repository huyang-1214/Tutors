// The Sessions folder bar on the Grill home: the open Sessions folder, a picker to switch, "＋ Add folder…" (typed
// or browsed) and "Remove from list". A folder the environment fixes is only shown, with the reason.
import { useState, type ReactElement } from "react";
import type { SessionsFolderChange, SessionsFolders } from "../../../shared/schemas";
import { ApiError, browseForFolder, changeSessionsFolders } from "../api";

type SessionsFolderBarProps = {
  folders: SessionsFolders;
  // The new list once the server has applied a change; the home reloads for the folder it leaves open.
  onChanged(folders: SessionsFolders): void;
  change?: (change: SessionsFolderChange) => Promise<SessionsFolders>;
  browse?: () => Promise<string | null>;
};

export function SessionsFolderBar({
  folders,
  onChanged,
  change = changeSessionsFolders,
  browse = browseForFolder,
}: SessionsFolderBarProps): ReactElement {
  // null while the add form is closed.
  const [typed, setTyped] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (folders.lockedReason !== undefined) {
    return (
      <p className="folder-bar">
        📁 Sessions folder: <code>{folders.currentFolder}</code> ({folders.lockedReason})
      </p>
    );
  }

  // Runs one request at a time, showing its refusal in red.
  const work = async (job: () => Promise<void>): Promise<void> => {
    setWorking(true);
    setProblem(null);
    try {
      await job();
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "The server didn't respond.");
    } finally {
      setWorking(false);
    }
  };
  const send = (sent: SessionsFolderChange): Promise<void> =>
    work(async () => {
      const changed = await change(sent);
      setTyped(null);
      onChanged(changed);
    });
  const closeForm = (): void => {
    setTyped(null);
    setProblem(null);
  };

  return (
    <div className="folder-bar">
      <div className="folder-bar-row">
        <label htmlFor="sessions-folder">📁 Sessions folder:</label>
        <select
          id="sessions-folder"
          className="model-select"
          value={folders.currentFolder}
          disabled={working}
          onChange={(event) => void send({ type: "select", folder: event.target.value })}
        >
          {folders.folders.map((folder) => (
            <option key={folder} value={folder}>
              {folder}
            </option>
          ))}
        </select>
        {typed === null && (
          <button type="button" className="link-button" disabled={working} onClick={() => setTyped("")}>
            ＋ Add folder…
          </button>
        )}
        {folders.folders.length > 1 && (
          <button
            type="button"
            className="link-button"
            title="Forget this folder here; the folder and its Sessions stay on disk"
            disabled={working}
            onClick={() => void send({ type: "remove", folder: folders.currentFolder })}
          >
            Remove from list
          </button>
        )}
        {working && <span className="muted">…</span>}
      </div>
      {typed !== null && (
        <form
          className="folder-bar-row"
          onSubmit={(event) => {
            event.preventDefault();
            void send({ type: "add", folder: typed });
          }}
          // Escape closes the form wherever the focus is inside it.
          onKeyDown={(event) => {
            if (event.key === "Escape") closeForm();
          }}
        >
          <input
            className="text-input folder-input"
            aria-label="The folder's full path"
            placeholder="D:\Study\Sessions"
            value={typed}
            autoFocus
            onChange={(event) => setTyped(event.target.value)}
          />
          <button
            type="button"
            disabled={working}
            onClick={() =>
              void work(async () => {
                const picked = await browse();
                if (picked !== null) setTyped(picked);
              })
            }
          >
            📂 Browse…
          </button>
          <button type="submit" className="primary-button" disabled={working}>
            Add and open
          </button>
          <button type="button" disabled={working} onClick={closeForm}>
            Cancel
          </button>
        </form>
      )}
      {problem !== null && <p className="problem">{problem}</p>}
    </div>
  );
}
