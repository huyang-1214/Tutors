// The Sessions folder bar on Home and the Mode pages: the open Sessions folder, a picker to switch, "＋ Add folder…" (typed
// or browsed) and "Remove from list". A folder the environment fixes is only shown, with the reason.
import { useState, type ReactElement } from "react";
import type { SessionsFolderChange, SessionsFolders } from "../../../shared/schemas";
import { browseForFolder, changeSessionsFolders } from "../api";
import { useProblemOf, useStrings } from "../language";

type SessionsFolderBarProps = {
  folders: SessionsFolders;
  // The new list once the server has applied a change; the page reloads for the folder it leaves open.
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
  const { home, shell } = useStrings();
  const problemOf = useProblemOf();
  const strings = home.folderBar;
  // null while the add form is closed.
  const [typed, setTyped] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (folders.lockedReason !== undefined) {
    return (
      <p className="folder-bar">
        {strings.label} <code>{folders.currentFolder}</code> ({folders.lockedReason})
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
      setProblem(problemOf(error));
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
        <label htmlFor="sessions-folder">{strings.label}</label>
        <select
          id="sessions-folder"
          className="folder-select"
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
            {strings.addFolder}
          </button>
        )}
        {folders.folders.length > 1 && (
          <button
            type="button"
            className="link-button"
            title={strings.removeTitle}
            disabled={working}
            onClick={() => void send({ type: "remove", folder: folders.currentFolder })}
          >
            {strings.remove}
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
            aria-label={strings.pathLabel}
            placeholder={strings.pathPlaceholder}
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
            {strings.browse}
          </button>
          <button type="submit" className="primary-button" disabled={working}>
            {strings.addAndOpen}
          </button>
          <button type="button" disabled={working} onClick={closeForm}>
            {shell.cancel}
          </button>
        </form>
      )}
      {problem !== null && <p className="problem">{problem}</p>}
    </div>
  );
}
