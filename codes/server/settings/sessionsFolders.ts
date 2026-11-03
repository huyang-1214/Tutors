// The Sessions folders list: the folders saved in the settings file, the open one, the checks on adding, selecting
// and removing one, and the folder fixed by the environment.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { SessionsFolderChange, SessionsFolders, SettingsFile } from "../../shared/schemas";
import { SessionsFolderError } from "../errors";
import { errnoCode, isFullPath, lookUpFolder } from "../files";
import { encodedCommand, PowerShellError, runPowerShell } from "../powerShell";
import type { SettingsStore } from "./settingsStore";

// The Sessions folder the environment fixes, and the reason the bar shows for it.
export type SessionsFolderLock = { folder: string; reason: string };

// SESSIONS_DIR fixes the Sessions folder: the list holds it alone and every change is refused.
export function sessionsFolderLock(env: Record<string, string | undefined>): SessionsFolderLock | undefined {
  const folder = env.SESSIONS_DIR?.trim();
  if (folder === undefined || folder === "") return undefined;
  return { folder: resolve(folder), reason: "set by the SESSIONS_DIR environment variable" };
}

// The saved list and open folder, the default folder alone when nothing usable is saved.
function savedSessionsFolders(settings: SettingsFile, defaultFolder: string): SessionsFolders {
  const saved = settings.sessionsFolders ?? [];
  const folders = saved.length > 0 ? saved : [defaultFolder];
  const current = settings.currentSessionsFolder;
  const listed = current === undefined ? undefined : folders.find((folder) => sameFolder(folder, current));
  return { folders, currentFolder: listed ?? folders[0]! };
}

// Windows compares folder paths without case.
function sameFolder(a: string, b: string): boolean {
  return resolve(a).toLowerCase() === resolve(b).toLowerCase();
}

export type SessionsFolderControl = {
  list(): SessionsFolders;
  // Applies the change, saves the list and opens the folder it leaves open; refuses with a SessionsFolderError.
  change(change: SessionsFolderChange): Promise<SessionsFolders>;
  // Refuses with a SessionsFolderError when the environment fixes the Sessions folder.
  refuseIfLocked(): void;
};

export type SessionsFolderControlDeps = {
  // Saves the list beside the other settings.
  settings: SettingsStore;
  defaultFolder: string;
  lock?: SessionsFolderLock | undefined;
  // True while Claude is working on a Session of the open folder.
  isBusy(): boolean;
  // Opens a Sessions folder: the app rebuilds everything that works on one.
  open(folder: string): void;
};

// Reads the saved list and opens its current folder (or the locked one).
export function createSessionsFolderControl(deps: SessionsFolderControlDeps): SessionsFolderControl {
  const { lock } = deps;
  if (lock !== undefined) {
    deps.open(lock.folder);
    const refuse = (): never => {
      throw new SessionsFolderError(`The Sessions folder is ${lock.reason}, so it can't be changed here.`);
    };
    return {
      list: () => ({ folders: [lock.folder], currentFolder: lock.folder, lockedReason: lock.reason }),
      change: async () => refuse(),
      refuseIfLocked: refuse,
    };
  }

  let state = savedSessionsFolders(deps.settings.read(), deps.defaultFolder);
  deps.open(state.currentFolder);
  const list = (): SessionsFolders => ({ folders: [...state.folders], currentFolder: state.currentFolder });

  // The list after the change, or a SessionsFolderError; checks the disk but changes nothing but a new folder.
  const plan = async (change: SessionsFolderChange): Promise<SessionsFolders> => {
    switch (change.type) {
      case "add": {
        const folder = await usableNewFolder(change.folder);
        const listed = state.folders.find((known) => sameFolder(known, folder));
        return listed !== undefined
          ? { folders: state.folders, currentFolder: listed }
          : { folders: [...state.folders, folder], currentFolder: folder };
      }
      case "select": {
        const folder = listedFolder(change.folder, " Add it first.");
        if ((await lookUpFolder(folder))?.found !== "folder") {
          throw new SessionsFolderError(`${folder} no longer exists. Remove it from the list, or add it again.`);
        }
        return { folders: state.folders, currentFolder: folder };
      }
      case "remove": {
        const folder = listedFolder(change.folder, "");
        const folders = state.folders.filter((known) => known !== folder);
        if (folders.length === 0) throw new SessionsFolderError("The list needs at least one folder.");
        return { folders, currentFolder: folder === state.currentFolder ? folders[0]! : state.currentFolder };
      }
    }
  };
  // The folder as listed, or a SessionsFolderError ending with `advice`.
  const listedFolder = (folder: string, advice: string): string => {
    const listed = isFullPath(folder.trim())
      ? state.folders.find((known) => sameFolder(known, folder.trim()))
      : undefined;
    if (listed === undefined) throw new SessionsFolderError(`That folder isn't in the list.${advice}`);
    return listed;
  };

  // Changes one at a time, so two quick clicks never save over each other.
  let changing = Promise.resolve();
  const busyMessage = "Claude is still working on a Session; switch folders once it's done.";
  const refuseIfBusy = (): void => {
    if (deps.isBusy()) throw new SessionsFolderError(busyMessage);
  };
  const apply = async (change: SessionsFolderChange): Promise<SessionsFolders> => {
    refuseIfBusy();
    const next = await plan(change);
    // A command may have been queued while the folder was checked.
    refuseIfBusy();
    await deps.settings.save({ sessionsFolders: next.folders, currentSessionsFolder: next.currentFolder });
    // A command may have started during the save, in the folder still open: the change is taken back. From here to
    // the switch nothing is awaited, so no command can start in between.
    if (deps.isBusy()) {
      await deps.settings.save({ sessionsFolders: state.folders, currentSessionsFolder: state.currentFolder });
      throw new SessionsFolderError(busyMessage);
    }
    const opening = !sameFolder(next.currentFolder, state.currentFolder);
    state = next;
    if (opening) deps.open(state.currentFolder);
    return list();
  };

  return {
    list,
    change(change) {
      const done = changing.then(() => apply(change));
      changing = done.then(
        () => {},
        () => {},
      );
      return done;
    },
    refuseIfLocked: () => {},
  };
}

// The full path of a folder fit to hold Sessions, created if it isn't there yet, or a SessionsFolderError.
async function usableNewFolder(typed: string): Promise<string> {
  const looked = await lookUpFolder(typed);
  if (looked === null) throw new SessionsFolderError("Give the folder's full path, e.g. D:\\Study\\Sessions");
  const folder = looked.path;
  if (existsSync(join(folder, "session.json"))) {
    throw new SessionsFolderError("That is one Session's own folder. Add the folder that holds your Sessions.");
  }
  if (looked.found === "file") throw new SessionsFolderError(`${folder} is a file, not a folder.`);
  try {
    await mkdir(folder, { recursive: true });
  } catch (error) {
    throw new SessionsFolderError(`${folder} can't be created (${errorCode(error)}).`);
  }
  // A Session is saved by writing a file and renaming it, so the check does the same.
  const probe = join(folder, `.write-check-${randomUUID()}.tmp`);
  try {
    await writeFile(probe, "");
    await rename(probe, `${probe}.done`);
    await rm(`${probe}.done`);
  } catch (error) {
    throw new SessionsFolderError(`${folder} can't be written to (${errorCode(error)}).`);
  } finally {
    await rm(probe, { force: true });
  }
  return folder;
}

function errorCode(error: unknown): string {
  return errnoCode(error) ?? "unknown error";
}

// The Windows folder picker, behind a seam: tests never open a real dialog.
export type FolderPicker = {
  // The folder the learner chose, or null when they cancelled. The dialog says what the folder is for.
  pickFolder(description: string): Promise<string | null>;
};

// A picker that answers `next` at once and records each time it was opened, with what it said.
export type FakeFolderPicker = FolderPicker & { next: string | null; picks: number; descriptions: string[] };

export function createFakeFolderPicker(): FakeFolderPicker {
  const picker: FakeFolderPicker = {
    next: null,
    picks: 0,
    descriptions: [],
    async pickFolder(description) {
      picker.picks++;
      picker.descriptions.push(description);
      return picker.next;
    },
  };
  return picker;
}

// The picker, its dialog saying what the folder is for.
const pickerScript = (description: string): string =>
  [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "Add-Type -AssemblyName System.Windows.Forms",
    // An invisible top-most owner keeps the dialog in front of the browser.
    "$owner = New-Object System.Windows.Forms.Form",
    "$owner.TopMost = $true",
    "$owner.ShowInTaskbar = $false",
    "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
    `$dialog.Description = '${description.replaceAll("'", "''")}'`,
    "$dialog.ShowNewFolderButton = $true",
    "if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }",
    "$owner.Dispose()",
  ].join("\n");

// The real picker: a FolderBrowserDialog from PowerShell in a single-threaded apartment, given ten minutes.
export function createWindowsFolderPicker(): FolderPicker {
  return {
    async pickFolder(description) {
      let output: string;
      try {
        output = await runPowerShell(encodedCommand(pickerScript(description)), {
          timeoutMs: 10 * 60 * 1000,
          sta: true,
        });
      } catch (error) {
        // Left open past the timeout counts as cancelled.
        if (error instanceof PowerShellError && error.timedOut) return null;
        throw new SessionsFolderError("The folder picker couldn't open. Type the folder's full path instead.");
      }
      const folder = output.trim();
      return folder === "" ? null : folder;
    },
  };
}
