// "📂 Add a Page set…" in the new-Session form, beside "💾 Save pages from a link…": it opens a row where the Page
// set's folder is typed (Add, or Enter) or chosen with the Windows folder picker (Browse, which adds it at once). The
// server puts its pages into the fetched-pages store and lists them, so they join the Documents list (ticked, with
// their words and addresses) without fetching. At Start they go as found pages do, with the Page set's Web links. A
// Page set saved from the "Save pages from a link" dialog joins the same way.
import { useState, type ReactElement } from "react";
import { browseForPageSetFolder, openPageSet } from "../api";
import { useProblemOf, useStrings } from "../language";
import { rememberPageSetFolder } from "./SavePageSet";
import type { WebLinks } from "./WebLinks";

export function AddPageSet({ web, disabled }: { web: WebLinks; disabled: boolean }): ReactElement {
  const { home, shell } = useStrings();
  const strings = home.pageSet;
  const problemOf = useProblemOf();
  // The row's folder; null while the row is closed.
  const [folder, setFolder] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const close = (): void => {
    setFolder(null);
    setProblem(null);
  };

  // Adds the folder's Page set, or the folder the picker chooses; nothing when none is chosen.
  const add = async (choose: () => Promise<string | null>): Promise<void> => {
    setWorking(true);
    setProblem(null);
    try {
      const chosen = await choose();
      if (chosen === null) return;
      const opened = await openPageSet(chosen);
      web.addPageSet(opened);
      rememberPageSetFolder(opened.folder);
      close();
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setWorking(false);
    }
  };
  const addTyped = (): Promise<void> => add(async () => (folder ?? "").trim());

  return (
    <div className="page-set-add">
      {folder === null ? (
        <button type="button" disabled={disabled} onClick={() => setFolder("")}>
          {strings.add}
        </button>
      ) : (
        <div
          className="page-set-row"
          // Escape closes the row wherever the focus is inside it.
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        >
          <input
            className="text-input folder-input"
            aria-label={strings.addLabel}
            placeholder={strings.folderPlaceholder}
            value={folder}
            autoFocus
            disabled={disabled || working}
            onChange={(event) => setFolder(event.target.value)}
            onKeyDown={(event) => {
              // Enter adds the Page set rather than submitting the new-Session form.
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (folder.trim() !== "") void addTyped();
            }}
          />
          <button type="button" disabled={disabled || working} onClick={() => void add(browseForPageSetFolder)}>
            {strings.browse}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={disabled || working || folder.trim() === ""}
            onClick={() => void addTyped()}
          >
            {strings.addFolder}
          </button>
          <button type="button" disabled={working} onClick={close}>
            {shell.cancel}
          </button>
        </div>
      )}
      {problem !== null && <p className="problem">{problem}</p>}
    </div>
  );
}
