// Saving found pages to a folder as a Page set, without making a Session: the "Save pages from a link" dialog's
// "💾 Save to a folder…". The folder is typed or chosen with the Windows folder picker. The row opens with a folder named after the start page's title beside the
// last Page set used (saved to or added), when there was one; a chosen folder gets that subfolder too, unless it is
// already named so (saving the same link into its Page set again).
import { useState, type ReactElement } from "react";
import type { PageSetSaved } from "../../../shared/schemas";
import { browseForPageSetFolder, revealPageSet, savePageSet } from "../api";
import { useProblemOf, useStrings } from "../language";
import { folderName, webLinksToSend, type ListedLink } from "./WebLinks";

export type SavePageSet = {
  // What would be saved: the ticked items listed, and every link held.
  toSave: ReturnType<typeof webLinksToSend>;
  // The folder row is open (null while it is closed).
  folder: string | null;
  working: boolean;
  problem: string | null;
  // The last save: how many items were sent, and what the server did.
  saved: { count: number; result: PageSetSaved } | null;
  open(): void;
  close(): void;
  setFolder(folder: string): void;
  browse(): Promise<void>;
  save(): Promise<void>;
  reveal(): Promise<void>;
};

// `onSaved`, when given, is told each saved Page set's folder; its failure shows as the save's would.
export function useSavePageSet(listed: ListedLink[], onSaved?: (folder: string) => Promise<void>): SavePageSet {
  const problemOf = useProblemOf();
  const [folder, setFolder] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavePageSet["saved"]>(null);
  const toSave = webLinksToSend(listed);

  // Runs one request at a time, showing its failure in red.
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

  return {
    toSave,
    folder,
    working,
    problem,
    saved,
    open: () => {
      const last = lastPageSetFolder();
      const title = startPageTitle(listed);
      const parent = last === null ? null : parentOf(last);
      setFolder(parent === null || title === null ? "" : inFolder(parent, title));
      setProblem(null);
    },
    close: () => {
      setFolder(null);
      setProblem(null);
    },
    setFolder,
    browse: () =>
      work(async () => {
        const picked = await browseForPageSetFolder();
        if (picked !== null) setFolder(suggestedFolder(picked, startPageTitle(listed)));
      }),
    save: () =>
      work(async () => {
        const items = toSave.fetchedItems;
        const result = await savePageSet({ folder: (folder ?? "").trim(), webLinks: toSave.webLinks, items });
        rememberPageSetFolder(result.folder);
        setSaved({ count: items.length, result });
        setFolder(null);
        await onSaved?.(result.folder);
      }),
    reveal: () => work(async () => (saved === null ? undefined : revealPageSet(saved.result.folder))),
  };
}

// "💾 Save to a folder…", which opens the folder row.
export function SavePageSetButton({ saving, disabled }: { saving: SavePageSet; disabled: boolean }): ReactElement {
  const strings = useStrings().home.pageSet;
  return (
    <button
      type="button"
      disabled={disabled || saving.working || saving.toSave.fetchedItems.length === 0}
      onClick={saving.open}
    >
      {strings.saveToFolder}
    </button>
  );
}

// The folder row (the folder, typed or browsed, Save and Cancel), why a save was refused, and what the last save did,
// with "📂 Open folder".
export function SavePageSetPanel({ saving }: { saving: SavePageSet }): ReactElement {
  const { home, shell } = useStrings();
  const strings = home.pageSet;
  const { folder, working, saved, problem } = saving;
  return (
    <div className="page-set-save">
      {folder !== null && (
        <div
          // Its controls wrap onto more lines rather than run past the dialog's edge, at any Text size.
          className="page-set-row wrapping-row"
          // Escape closes the row wherever the focus is inside it.
          onKeyDown={(event) => {
            if (event.key === "Escape") saving.close();
          }}
        >
          <input
            className="text-input folder-input"
            aria-label={strings.folderLabel}
            placeholder={strings.folderPlaceholder}
            value={folder}
            autoFocus
            disabled={working}
            onChange={(event) => saving.setFolder(event.target.value)}
            onKeyDown={(event) => {
              // Enter saves at once.
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (folder.trim() !== "") void saving.save();
            }}
          />
          <button type="button" disabled={working} onClick={() => void saving.browse()}>
            {strings.browse}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={working || folder.trim() === "" || saving.toSave.fetchedItems.length === 0}
            onClick={() => void saving.save()}
          >
            {strings.save}
          </button>
          <button type="button" disabled={working} onClick={saving.close}>
            {shell.cancel}
          </button>
          {working && <span className="muted">{strings.saving}</span>}
        </div>
      )}
      {problem !== null && <p className="problem">{problem}</p>}
      {saved !== null && (
        <p className="page-set-saved">
          <span>{strings.saved(saved.count, saved.result.folder)}</span>
          {saved.result.replaced + saved.result.kept > 0 && (
            <span className="muted">{strings.savedInto(saved.result.added, saved.result.replaced)}</span>
          )}
          <button type="button" className="link-button" disabled={working} onClick={() => void saving.reveal()}>
            {strings.openFolder}
          </button>
        </p>
      )}
    </div>
  );
}

// The last Page set folder saved to or added, remembered in this browser only, as a convenience: none when the browser
// keeps nothing.
const lastFolderKey = "grill-tutor-last-page-set";

export function rememberPageSetFolder(folder: string): void {
  try {
    localStorage.setItem(lastFolderKey, folder);
  } catch {
    // Nothing remembered: the row opens empty.
  }
}

function lastPageSetFolder(): string | null {
  try {
    return localStorage.getItem(lastFolderKey);
  } catch {
    return null;
  }
}

// The first crawled link's start page's title, as its item is named (without the extension): the subfolder
// suggested. An added Page set's pages are never the start page.
function startPageTitle(listed: ListedLink[]): string | null {
  for (const { link } of listed) {
    if (link.kind !== "link" || link.found === null) continue;
    const name = link.found.items[0]?.name;
    return name === undefined ? null : name.replace(/\.[^.]*$/, "");
  }
  return null;
}

// The chosen folder with a subfolder named after the start page, unless it is named so already.
function suggestedFolder(picked: string, title: string | null): string {
  if (title === null || title === "" || folderName(picked).toLowerCase() === title.toLowerCase()) return picked;
  return inFolder(picked, title);
}

// The folder holding this one, null for a drive or a folder named alone.
function parentOf(folder: string): string | null {
  const trimmed = folder.replace(/[\\/]+$/, "");
  const cut = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  return cut <= 0 ? null : trimmed.slice(0, cut);
}

// `name` inside `folder`, joined with the separator the folder is written with.
function inFolder(folder: string, name: string): string {
  const separator = folder.includes("/") && !folder.includes("\\") ? "/" : "\\";
  return `${folder.replace(/[\\/]+$/, "")}${separator}${name}`;
}
