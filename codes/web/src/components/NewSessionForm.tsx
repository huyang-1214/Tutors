import { useRef, useState, type ReactElement } from "react";
import { documentTypeOf, isConverted } from "../../../shared/fileTypes";
import type { DocumentCheck, HomeData, Model } from "../../../shared/schemas";
import { sessionNameProblem, suggestSessionName } from "../../../shared/sessionName";
import { ApiError, checkDocuments, createSession } from "../api";
import { navigate } from "../router";
import { DropZone } from "./DropZone";

// A dropped file; sha256 is null while the browser is still hashing it (or couldn't, which is its problem), and
// conversion is null until known: while hashing, then while the server checks a file that needs converting.
type DroppedFile = {
  key: number;
  file: File;
  sha256: string | null;
  conversion: DocumentCheck["conversion"] | null;
  problem: string | null;
};
type Drops = { files: DroppedFile[]; leftOut: string[] };

const modelLabels: Record<Model, string> = { "claude-opus-5-5": "Opus 5.5", "claude-sonnet-5-5": "Sonnet 5.5" };

export function NewSessionForm({ home, today = new Date() }: { home: HomeData; today?: Date }): ReactElement {
  const [drops, setDrops] = useState<Drops>({ files: [], leftOut: [] });
  // null until the learner types: the name follows the suggestion until then.
  const [typedName, setTypedName] = useState<string | null>(null);
  const [directions, setDirections] = useState("");
  const [model, setModel] = useState<Model>("claude-opus-5-5");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const nextKey = useRef(0);

  const { files, leftOut } = drops;
  const firstFile = files[0];
  const name = typedName ?? (firstFile ? suggestSessionName(today, firstFile.file.name, home.takenNames) : "");
  const nameProblem = sessionNameProblem(name, home.takenNames);
  const checking = files.some((dropped) => dropped.conversion === null && dropped.problem === null);
  const fileProblem = files.some((dropped) => dropped.problem !== null);
  const canStart = files.length > 0 && nameProblem === null && !checking && !fileProblem && !creating;

  const addFiles = async (added: File[]): Promise<void> => {
    const entries: DroppedFile[] = added.map((file) => ({
      key: nextKey.current++,
      file,
      sha256: null,
      conversion: null,
      problem: file.size === 0 ? "This file is empty." : null,
    }));
    setDrops((current) => ({ files: [...current.files, ...entries], leftOut: [] }));
    const hashes = await Promise.all(entries.map((entry) => sha256Of(entry.file).catch(() => null)));
    setDrops((current) => entries.reduce((next, entry, index) => withHash(next, entry.key, hashes[index]!), current));

    // Only files that need converting can be in the cache already, or have a problem the server knows of.
    const toCheck = entries.flatMap((entry, index) => {
      const sha256 = hashes[index];
      return sha256 !== null && sha256 !== undefined && entry.problem === null && needsConverting(entry.file)
        ? [{ key: entry.key, name: entry.file.name, sha256 }]
        : [];
    });
    if (toCheck.length === 0) return;
    const checked = await checkDocuments(toCheck.map(({ name, sha256 }) => ({ name, sha256 }))).catch(() => null);
    setDrops((current) => toCheck.reduce((next, { key }, index) => withCheck(next, key, checked?.[index]), current));
  };

  const start = async (): Promise<void> => {
    setCreating(true);
    setCreateError(null);
    const form = new FormData();
    for (const dropped of files) form.append("files", dropped.file);
    form.append("name", name);
    form.append("directions", directions);
    form.append("model", model);
    form.append("startWith", "grill");
    try {
      const view = await createSession(form);
      navigate(`/sessions/${encodeURIComponent(view.session.id)}`);
    } catch (error) {
      setCreateError(error instanceof ApiError ? error.message : "The server didn't respond.");
      setCreating(false);
    }
  };

  return (
    <form
      className="new-session"
      onSubmit={(event) => {
        event.preventDefault();
        if (canStart) void start();
      }}
    >
      <DropZone onFiles={(added) => void addFiles(added)} />
      {leftOut.map((message, index) => (
        <p key={index} className="muted">
          {message}
        </p>
      ))}
      {files.length > 0 && (
        <ul className="dropped-files">
          {files.map((dropped) => (
            <li key={dropped.key}>
              <span>📄 {dropped.file.name}</span>
              {dropped.problem === null && conversionTag(dropped.conversion)}
              <button
                type="button"
                className="link-button"
                disabled={creating}
                onClick={() =>
                  setDrops((current) => ({ ...current, files: current.files.filter((f) => f.key !== dropped.key) }))
                }
              >
                remove
              </button>
              {dropped.problem !== null && <span className="problem">{dropped.problem}</span>}
            </li>
          ))}
        </ul>
      )}

      <label className="field-label" htmlFor="session-name">
        Session name <span className="muted">· also the folder name</span>
      </label>
      <input
        id="session-name"
        className="text-input"
        value={name}
        placeholder="e.g. Media granularity · client prep"
        disabled={creating}
        onChange={(event) => setTypedName(event.target.value)}
      />
      {nameProblem === null ? (
        <p className="muted">📁 {folderPath(home.sessionsRoot, name)}</p>
      ) : (
        // An untouched empty form isn't scolded for having no name yet.
        (typedName !== null || files.length > 0) && <p className="problem">{nameProblem}</p>
      )}

      <label className="field-label" htmlFor="session-directions">
        Directions <span className="muted">· what to focus on, why, and how deep</span>
      </label>
      <textarea
        id="session-directions"
        className="text-input"
        rows={4}
        value={directions}
        placeholder="e.g. I present this to the client next week. Focus on why we shrink split-level coefficients, without maths jargon."
        disabled={creating}
        onChange={(event) => setDirections(event.target.value)}
      />

      <div className="form-footer">
        <select
          aria-label="Model"
          value={model}
          disabled={creating}
          onChange={(event) => setModel(event.target.value as Model)}
        >
          {Object.entries(modelLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <span className="muted">Name, documents and directions lock once you start.</span>
        <button type="submit" className="primary-button" disabled={!canStart}>
          Start →
        </button>
      </div>
      {creating && <p className="muted">⏳ {creatingMessage(files)}</p>}
      {createError !== null && <p className="problem">{createError}</p>}
    </form>
  );
}

function needsConverting(file: File): boolean {
  const type = documentTypeOf(file.name);
  return type !== null && isConverted(type);
}

function conversionTag(conversion: DroppedFile["conversion"]): ReactElement | null {
  if (conversion === null) return <span className="tag">checking…</span>;
  if (conversion === "cached") return <span className="tag">✓ already converted</span>;
  if (conversion === "needed") return <span className="tag">will be converted</span>;
  return null;
}

// "Converting 2 new files, reusing 1…", or just saving when nothing needs converting.
function creatingMessage(files: DroppedFile[]): string {
  const converting = files.filter((dropped) => dropped.conversion === "needed").length;
  const reusing = files.filter((dropped) => dropped.conversion === "cached").length;
  if (converting === 0) return "Saving your documents…";
  const newFiles = `Converting ${converting} new ${converting === 1 ? "file" : "files"}`;
  return reusing === 0 ? `${newFiles}…` : `${newFiles}, reusing ${reusing}…`;
}

// Records the server's check of a file. A failed check (no answer) counts as "will be converted".
function withCheck(drops: Drops, key: number, check: DocumentCheck | undefined): Drops {
  return {
    ...drops,
    files: drops.files.map((dropped) =>
      dropped.key === key
        ? { ...dropped, conversion: check?.conversion ?? "needed", problem: dropped.problem ?? check?.problem ?? null }
        : dropped,
    ),
  };
}

// Records a finished hash, or leaves the file out when an earlier one has the same content.
// A null hash means the browser couldn't read the file.
function withHash(drops: Drops, key: number, sha256: string | null): Drops {
  const dropped = drops.files.find((f) => f.key === key);
  if (dropped === undefined) return drops; // removed while hashing
  if (sha256 === null) {
    const problem = dropped.problem ?? "Couldn't read this file.";
    return { ...drops, files: drops.files.map((f) => (f.key === key ? { ...f, problem } : f)) };
  }
  const same = drops.files.find((f) => f.sha256 === sha256);
  if (same !== undefined) {
    return {
      files: drops.files.filter((f) => f.key !== key),
      leftOut: [
        ...drops.leftOut,
        `${dropped.file.name} has the same content as ${same.file.name}, so it was left out.`,
      ],
    };
  }
  // A file read as it is needs no check; one to convert waits for the server's.
  const conversion = needsConverting(dropped.file) ? null : "none";
  return { ...drops, files: drops.files.map((f) => (f.key === key ? { ...f, sha256, conversion } : f)) };
}

async function sha256Of(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function folderPath(sessionsFolder: string, name: string): string {
  const separator = sessionsFolder.includes("\\") ? "\\" : "/";
  const parent = sessionsFolder.endsWith(separator) ? sessionsFolder.slice(0, -1) : sessionsFolder;
  return `${parent}${separator}${name}${separator}`;
}
