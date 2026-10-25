// The Sessions folders list: the folders saved in the settings file, the open one, the checks on adding, selecting
// and removing one, and the folder fixed by the environment.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import type { SessionsFolderChange, SessionsFolders } from "../../shared/schemas";
import { SessionsFolderError } from "../errors";

// settings.json: other keys are kept as they are, so a newer app's settings survive this one saving.
const settingsSchema = z.looseObject({
  sessionsFolders: z.array(z.string()).optional(),
  currentSessionsFolder: z.string().optional(),
});
type Settings = z.infer<typeof settingsSchema>;

// The Sessions folder the environment fixes, and the reason the bar shows for it.
export type SessionsFolderLock = { folder: string; reason: string };

// SESSIONS_DIR fixes the Sessions folder: the list holds it alone and every change is refused.
export function sessionsFolderLock(env: Record<string, string | undefined>): SessionsFolderLock | undefined {
  const folder = env.SESSIONS_DIR?.trim();
  if (folder === undefined || folder === "") return undefined;
  return { folder: resolve(folder), reason: "set by the SESSIONS_DIR environment variable" };
}

// The saved list and open folder, the default folder alone when nothing usable is saved. Also returns the whole
// settings object, so a save keeps its other keys. Read once at startup, before the app serves anything.
export function readSavedSessionsFolders(
  settingsFile: string,
  defaultFolder: string,
): { folders: string[]; currentFolder: string; settings: Settings } {
  const settings = readSettings(settingsFile);
  const saved = settings.sessionsFolders ?? [];
  const folders = saved.length > 0 ? saved : [defaultFolder];
  const current = settings.currentSessionsFolder;
  const listed = current === undefined ? undefined : folders.find((folder) => sameFolder(folder, current));
  return { folders, currentFolder: listed ?? folders[0]!, settings };
}

// The settings object, or an empty one when the file is missing or isn't a JSON object. A known setting that doesn't
// fit is dropped alone, so the defaults stand in for it and every other key is kept.
function readSettings(settingsFile: string): Settings {
  let text: string;
  try {
    text = readFileSync(settingsFile, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    console.error(`${settingsFile} isn't JSON, so the default Sessions folder opens:`, error);
    return {};
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    console.error(`${settingsFile} isn't a JSON object, so the default Sessions folder opens.`);
    return {};
  }
  const settings: Record<string, unknown> = { ...json };
  for (const [key, schema] of Object.entries(settingsSchema.shape)) {
    if (!schema.safeParse(settings[key]).success) {
      console.error(`${settingsFile} has an unusable ${key}, so its default is used.`);
      delete settings[key];
    }
  }
  return settingsSchema.parse(settings);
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
  settingsFile: string;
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

  const saved = readSavedSessionsFolders(deps.settingsFile, deps.defaultFolder);
  const settings = saved.settings;
  let state: SessionsFolders = { folders: saved.folders, currentFolder: saved.currentFolder };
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
        const found = await stat(folder).catch(() => null);
        if (found === null || !found.isDirectory()) {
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
  const refuseIfBusy = (): void => {
    if (deps.isBusy()) {
      throw new SessionsFolderError("Claude is still working on a Session; switch folders once it's done.");
    }
  };
  const apply = async (change: SessionsFolderChange): Promise<SessionsFolders> => {
    refuseIfBusy();
    const next = await plan(change);
    // A command may have been queued while the folder was checked.
    refuseIfBusy();
    await saveSettings(deps.settingsFile, {
      ...settings,
      sessionsFolders: next.folders,
      currentSessionsFolder: next.currentFolder,
    });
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
  const trimmed = typed.trim();
  if (!isFullPath(trimmed)) throw new SessionsFolderError("Give the folder's full path, e.g. D:\\Study\\Sessions");
  const folder = resolve(trimmed);
  if (existsSync(join(folder, "session.json"))) {
    throw new SessionsFolderError("That is one Session's own folder. Add the folder that holds your Sessions.");
  }
  const found = await stat(folder).catch(() => null);
  if (found !== null && !found.isDirectory()) throw new SessionsFolderError(`${folder} is a file, not a folder.`);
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
  return (error as NodeJS.ErrnoException).code ?? "unknown error";
}

// A drive path such as D:\Study, a network path such as \\server\share, or, off Windows, a path from the root.
export function isFullPath(path: string): boolean {
  if (process.platform !== "win32") return isAbsolute(path);
  return /^[a-zA-Z]:[\\/]/.test(path) || /^[\\/]{2}[^\\/]/.test(path);
}

// The Windows folder picker, behind a seam: tests never open a real dialog.
export type FolderPicker = {
  // The folder the learner chose, or null when they cancelled.
  pickFolder(): Promise<string | null>;
};

// A picker that answers `next` at once and counts how often it was opened.
export type FakeFolderPicker = FolderPicker & { next: string | null; picks: number };

export function createFakeFolderPicker(): FakeFolderPicker {
  const picker: FakeFolderPicker = {
    next: null,
    picks: 0,
    async pickFolder() {
      picker.picks++;
      return picker.next;
    },
  };
  return picker;
}

const pickerScript = [
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "Add-Type -AssemblyName System.Windows.Forms",
  // An invisible top-most owner keeps the dialog in front of the browser.
  "$owner = New-Object System.Windows.Forms.Form",
  "$owner.TopMost = $true",
  "$owner.ShowInTaskbar = $false",
  "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
  "$dialog.Description = 'Choose a folder to keep Sessions in'",
  "$dialog.ShowNewFolderButton = $true",
  "if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }",
  "$owner.Dispose()",
].join("\n");

// The real picker: a FolderBrowserDialog from PowerShell in a single-threaded apartment, given ten minutes.
export function createWindowsFolderPicker(): FolderPicker {
  return {
    pickFolder: () =>
      new Promise((resolvePick, reject) => {
        execFile(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-ExecutionPolicy",
            "Bypass",
            "-EncodedCommand",
            Buffer.from(pickerScript, "utf16le").toString("base64"),
          ],
          { encoding: "utf8", timeout: 10 * 60 * 1000, windowsHide: true },
          (error, stdout) => {
            // Left open past the timeout counts as cancelled.
            if (error !== null && !error.killed) {
              reject(new SessionsFolderError("The folder picker couldn't open. Type the folder's full path instead."));
              return;
            }
            const folder = error === null ? stdout.trim() : "";
            resolvePick(folder === "" ? null : folder);
          },
        );
      }),
  };
}

// Writes the settings file whole, through a temp file, so a crash never leaves half a file.
export async function saveSettings(settingsFile: string, settings: Settings): Promise<void> {
  const temp = `${settingsFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, `${JSON.stringify(settings, null, 2)}\n`);
    await rename(temp, settingsFile);
  } finally {
    await rm(temp, { force: true });
  }
}
