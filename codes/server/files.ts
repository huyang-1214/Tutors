// File helpers shared by every module that saves to disk: atomic writes, retried renames and removals, missing files
// as null, paths kept inside a folder, and typed folder paths checked the way the app's dialogs check them.
import { randomUUID } from "node:crypto";
import { rename, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";

// The error code of a failed file operation ("ENOENT", "EPERM"…), or undefined for any other error.
export function errnoCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

// What the promise gives, or null when the file or folder it reads isn't there.
export async function orNullIfMissing<T>(reading: Promise<T>): Promise<T | null> {
  try {
    return await reading;
  } catch (error) {
    if (errnoCode(error) === "ENOENT") return null;
    throw error;
  }
}

// Writes the file whole through a temp file beside it, so a crash never leaves half a file.
export function writeTextAtomically(path: string, text: string): Promise<void> {
  return writeBytesAtomically(path, text);
}

// Writes the file whole, as writeTextAtomically does: text as UTF-8, bytes as they are.
export async function writeBytesAtomically(path: string, data: string | Uint8Array): Promise<void> {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, data);
    await renameWithRetries(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

// The value as indented JSON, written atomically.
export function writeJsonAtomically(path: string, value: unknown): Promise<void> {
  return writeTextAtomically(path, `${JSON.stringify(value, null, 2)}\n`);
}

// Windows refuses to replace a file another handle has open, such as a view being read while a command writes, and
// a virus scanner may hold a file just written: the rename is tried again for a moment before it fails.
export async function renameWithRetries(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = errnoCode(error);
      if (!(code === "EPERM" || code === "EACCES" || code === "EBUSY") || attempt === 10) throw error;
      await new Promise((resolveWait) => setTimeout(resolveWait, attempt * 10));
    }
  }
}

// Removes a file or folder, if there, retried for a moment: the Claude process of a call just cancelled may still
// hold a file in it open.
export function removeWithRetries(path: string): Promise<void> {
  return rm(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

// Whether a resolved path lies inside the folder (never the folder itself). A path read from a record on disk is
// data too, and must not reach outside.
export function isInside(folder: string, path: string): boolean {
  return path.startsWith(folder + sep);
}

// A drive path such as D:\Study, a network path such as \\server\share, or, off Windows, a path from the root.
export function isFullPath(path: string): boolean {
  if (process.platform !== "win32") return isAbsolute(path);
  return /^[a-zA-Z]:[\\/]/.test(path) || /^[\\/]{2}[^\\/]/.test(path);
}

// A folder path as the learner typed it: null when it isn't a full path, else the resolved path and what is there.
export async function lookUpFolder(
  typed: string,
): Promise<{ path: string; found: "folder" | "file" | "nothing" } | null> {
  const trimmed = typed.trim();
  if (!isFullPath(trimmed)) return null;
  const path = resolve(trimmed);
  const found = await stat(path).catch(() => null);
  return { path, found: found === null ? "nothing" : found.isDirectory() ? "folder" : "file" };
}
