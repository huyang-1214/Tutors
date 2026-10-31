// Saving found pages to a folder as a Page set, without making a Session: the new-Session form's "💾 Save ticked
// pages to a folder…" beside Start, and the Welcome page dialog's "💾 Save to a folder…". The folder is typed or
// chosen with the Windows folder picker; a chosen folder gets a subfolder named after the start page's title, unless
// it is already named so (saving the same link into its Page set again).
import { useState, type ReactElement } from "react";
import type { PageSetSaved } from "../../../shared/schemas";
import { browseForPageSetFolder, revealPageSet, savePageSet } from "../api";
import { useProblemOf, useStrings } from "../language";
import { webLinksToSend, type ListedLink } from "./WebLinks";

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

export function useSavePageSet(listed: ListedLink[]): SavePageSet {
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
      setFolder("");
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
        setSaved({ count: items.length, result });
        setFolder(null);
      }),
    reveal: () => work(async () => (saved === null ? undefined : revealPageSet(saved.result.folder))),
  };
}

// The button that opens the folder row; `label` says what it saves.
export function SavePageSetButton({
  pageSet,
  label,
  disabled,
}: {
  pageSet: SavePageSet;
  label: string;
  disabled: boolean;
}): ReactElement {
  return (
    <button
      type="button"
      disabled={disabled || pageSet.working || pageSet.toSave.fetchedItems.length === 0}
      onClick={pageSet.open}
    >
      {label}
    </button>
  );
}

// The folder row (the folder, typed or browsed, Save and Cancel), why a save was refused, and what the last save did,
// with "📂 Open folder".
export function SavePageSetPanel({ pageSet }: { pageSet: SavePageSet }): ReactElement {
  const { home, shell } = useStrings();
  const strings = home.pageSet;
  const { folder, working, saved, problem } = pageSet;
  return (
    <div className="page-set-save">
      {folder !== null && (
        <div
          className="page-set-row"
          // Escape closes the row wherever the focus is inside it.
          onKeyDown={(event) => {
            if (event.key === "Escape") pageSet.close();
          }}
        >
          <input
            className="text-input folder-input"
            aria-label={strings.folderLabel}
            placeholder={strings.folderPlaceholder}
            value={folder}
            autoFocus
            disabled={working}
            onChange={(event) => pageSet.setFolder(event.target.value)}
            onKeyDown={(event) => {
              // Enter saves rather than submitting the new-Session form.
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (folder.trim() !== "") void pageSet.save();
            }}
          />
          <button type="button" disabled={working} onClick={() => void pageSet.browse()}>
            {strings.browse}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={working || folder.trim() === "" || pageSet.toSave.fetchedItems.length === 0}
            onClick={() => void pageSet.save()}
          >
            {strings.save}
          </button>
          <button type="button" disabled={working} onClick={pageSet.close}>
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
          <button type="button" className="link-button" disabled={working} onClick={() => void pageSet.reveal()}>
            {strings.openFolder}
          </button>
        </p>
      )}
    </div>
  );
}

// The first crawled link's start page's title, as its item is named (without the extension): the subfolder suggested.
function startPageTitle(listed: ListedLink[]): string | null {
  const name = listed.find(({ link }) => link.ended !== null)?.link.ended?.items[0]?.name;
  return name === undefined ? null : name.replace(/\.[^.]*$/, "");
}

// The chosen folder with a subfolder named after the start page, unless it is named so already.
function suggestedFolder(picked: string, title: string | null): string {
  const separator = picked.includes("/") && !picked.includes("\\") ? "/" : "\\";
  const parent = picked.replace(/[\\/]+$/, "");
  const last = parent.split(/[\\/]/).at(-1) ?? "";
  if (title === null || title === "" || last.toLowerCase() === title.toLowerCase()) return picked;
  return `${parent}${separator}${title}`;
}
