// Opens a folder on the learner's desktop (Explorer on Windows), behind a seam: tests never open a window. Callers
// check the folder first: Explorer runs a program it is given in place of a folder.
import { spawn } from "node:child_process";

export type FolderOpener = {
  open(folder: string): Promise<void>;
};

// An opener that records the folders it was asked to open.
export type FakeFolderOpener = FolderOpener & { opened: string[] };

export function createFakeFolderOpener(): FakeFolderOpener {
  const opener: FakeFolderOpener = {
    opened: [],
    async open(folder) {
      opener.opened.push(folder);
    },
  };
  return opener;
}

// The real opener: a new Explorer window on the folder (`open` or `xdg-open` off Windows), not waited for.
export function createDesktopFolderOpener(): FolderOpener {
  return {
    async open(folder) {
      const command =
        process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
      spawn(command, [folder], { detached: true, stdio: "ignore" }).on("error", console.error).unref();
    },
  };
}
