import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettingsFile } from "../../shared/schemas";
import { createSessionsFolderControl } from "./sessionsFolders";
import { createSettingsStore, type SettingsStore } from "./settingsStore";

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "grill-folder-control-"));
  made.push(folder);
  return folder;
}

describe("a Sessions folder switch and a command starting during it", () => {
  it("is taken back when a command starts while the switch is being saved, and the open folder stays", async () => {
    const first = tempFolder();
    const second = tempFolder();
    const settingsFile = join(tempFolder(), "settings.json");
    writeFileSync(settingsFile, JSON.stringify({ sessionsFolders: [first, second], currentSessionsFolder: first }));
    const saved = createSettingsStore(settingsFile);
    // The first save waits until released, as a slow disk would.
    let release: (() => void) | undefined;
    const settings: SettingsStore = {
      ...saved,
      async save(change: Partial<SettingsFile>) {
        if (release === undefined) await new Promise<void>((resolve) => (release = resolve));
        return saved.save(change);
      },
    };
    let busy = false;
    const opened: string[] = [];
    const control = createSessionsFolderControl({
      settings,
      defaultFolder: first,
      isBusy: () => busy,
      open: (folder) => opened.push(folder),
    });

    const switching = control.change({ type: "select", folder: second });
    await vi.waitFor(() => expect(release).toBeDefined());
    busy = true;
    release!();

    await expect(switching).rejects.toThrow("Claude is still working on a Session; switch folders once it's done.");
    expect(opened).toEqual([first]);
    expect(control.list()).toEqual({ folders: [first, second], currentFolder: first });
    expect(JSON.parse(readFileSync(settingsFile, "utf8")).currentSessionsFolder).toBe(first);
  });
});
