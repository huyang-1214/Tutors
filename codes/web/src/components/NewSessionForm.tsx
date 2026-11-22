import { useEffect, useRef, useState, type ReactElement } from "react";
import { documentTypeOf, isConverted } from "../../../shared/fileTypes";
import {
  maxDirectionsLength,
  type CopyPrefill,
  type DocumentCheck,
  type DocumentRef,
  type HomeData,
  type Mode,
  type Model,
} from "../../../shared/schemas";
import { sessionNameProblem, suggestSessionName } from "../../../shared/sessionName";
import type { HomeStrings } from "../../../shared/strings/home";
import { checkDocuments, createSession, openPageSet } from "../api";
import { useProblemOf, useStrings } from "../language";
import { navigate, sessionPagePath } from "../router";
import { AddPageSet } from "./AddPageSet";
import { DropZone } from "./DropZone";
import { ModelSelect } from "./ModelSelect";
import { SavePagesDialog } from "./SavePagesDialog";
import {
  CopiedLinkRows,
  FoundItemRows,
  listedLinks,
  namingPage,
  totalWords,
  useWebLinks,
  webLinkOf,
  webLinksToSend,
  type CrawledLink,
} from "./WebLinks";

// A file on the form: dropped (`file`), or one of a Copy's original Documents, kept from the original's folder
// (`file` null, its hash known; a web Document's `address` too). sha256 is null while the browser is still hashing a
// dropped file (or couldn't, which is its problem), and conversion is null until known: while hashing, then while the
// server checks a file that needs converting. `words` is a kept Document's when the server knows them, else null (a
// dropped file's are never known).
type DroppedFile = {
  key: number;
  name: string;
  file: File | null;
  address?: string;
  words: number | null;
  sha256: string | null;
  conversion: DocumentCheck["conversion"] | null;
  problem: string | null;
};
type Drops = { files: DroppedFile[]; leftOut: string[] };

const modes: readonly Mode[] = ["learn", "grill"];

// Home's form: makes a Session from dropped files and the pages of Page sets, added with "📂 Add a Page set…", or saved
// from a link with "💾 Save pages from a link…", which adds the Page set it saves. It ends with a Start button per
// Mode, each opening the new Session in its Mode; Enter starts nothing, as no Mode is chosen. `prefill` makes the form
// a Copy of another Session: its name, Directions, model, Documents and Web links, each removable; a Copy's Web link is
// found again in that dialog.
export function NewSessionForm({
  home,
  prefill,
  today = new Date(),
}: {
  home: HomeData;
  prefill?: CopyPrefill;
  today?: Date;
}): ReactElement {
  const { home: homeStrings } = useStrings();
  const problemOf = useProblemOf();
  const strings = homeStrings.form;
  const [drops, setDrops] = useState<Drops>(() => ({ files: keptFiles(prefill), leftOut: [] }));
  // Kept Documents take the first keys.
  const nextKey = useRef(prefill?.files.length ?? 0);
  // null until the learner types: the name follows the suggestion until then. A Copy's suggestion comes with it.
  const [typedName, setTypedName] = useState<string | null>(prefill?.suggestedName ?? null);
  const [directions, setDirections] = useState(prefill?.directions ?? "");
  const [model, setModel] = useState<Model>(prefill?.model ?? "claude-opus-5-5");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const web = useWebLinks(prefill?.webLinks ?? []);
  // The "Save pages from a link" dialog, while open; `copied` is the Copy's link it finds again, if any.
  const [linkDialog, setLinkDialog] = useState<{ copied: CrawledLink | null } | null>(null);

  const { files, leftOut } = drops;
  const listed = listedLinks(
    web.links,
    files.flatMap(({ sha256 }) => (sha256 === null ? [] : [sha256])),
  );
  const toSend = webLinksToSend(listed);
  const words = totalWords(
    listed,
    files.map((dropped) => dropped.words),
  );
  // The name comes from the first file, else from the first page Start would send (a Page set's first Web link's
  // starting page, unless it is missing, unticked or left out).
  const nameFrom = files[0]?.name ?? namingPage(listed);
  const name = typedName ?? (nameFrom === undefined ? "" : suggestSessionName(today, nameFrom, home.takenNames));
  const nameProblem = sessionNameProblem(name, home.takenNames, homeStrings.nameRules);
  const checking = files.some((dropped) => dropped.conversion === null && dropped.problem === null);
  const fileProblem = files.some((dropped) => dropped.problem !== null);
  const hasDocuments = files.length > 0 || toSend.fetchedItems.length > 0;
  const canStart = hasDocuments && nameProblem === null && !checking && !fileProblem && !creating;

  // A Copy's kept Documents are checked like dropped files as the form opens.
  useEffect(() => {
    let current = true;
    const kept = keptFiles(prefill).flatMap(({ key, name, sha256 }) =>
      sha256 !== null && needsConverting(name) ? [{ key, name, sha256 }] : [],
    );
    void checkFiles(kept).then((update) => current && setDrops(update));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the Documents the form opened with
  }, []);

  const addFiles = async (added: File[]): Promise<void> => {
    const entries = added.map((file) => ({
      key: nextKey.current++,
      name: file.name,
      file,
      words: null,
      sha256: null,
      conversion: null,
      problem: file.size === 0 ? strings.emptyFile : null,
    }));
    setDrops((current) => ({ files: [...current.files, ...entries], leftOut: [] }));
    const hashes = await Promise.all(entries.map((entry) => sha256Of(entry.file).catch(() => null)));
    setDrops((current) =>
      entries.reduce((next, entry, index) => withHash(next, entry.key, hashes[index]!, strings), current),
    );
    const update = await checkFiles(
      entries.flatMap((entry, index) => {
        const sha256 = hashes[index];
        return sha256 !== null && sha256 !== undefined && entry.problem === null && needsConverting(entry.name)
          ? [{ key: entry.key, name: entry.name, sha256 }]
          : [];
      }),
    );
    setDrops(update);
  };

  const start = async (mode: Mode): Promise<void> => {
    setCreating(true);
    setCreateError(null);
    const form = new FormData();
    for (const dropped of files) {
      if (dropped.file === null) form.append("keptFileNames", dropped.name);
      else form.append("files", dropped.file);
    }
    for (const item of toSend.fetchedItems) form.append("fetchedItems", JSON.stringify(item));
    for (const link of toSend.webLinks) form.append("webLinks", JSON.stringify(link));
    form.append("name", name);
    form.append("directions", directions);
    form.append("model", model);
    form.append("startWith", mode);
    if (prefill !== undefined) form.append("copiedFrom", prefill.copiedFrom);
    try {
      const view = await createSession(form);
      navigate(sessionPagePath(view.session.id, mode));
    } catch (error) {
      setCreateError(problemOf(error));
      setCreating(false);
    }
  };

  return (
    <>
      <form className="new-session" onSubmit={(event) => event.preventDefault()}>
        {prefill !== undefined && (
          <p className="copy-banner">
            {strings.copyingBefore}
            <strong>{prefill.copiedFrom}</strong>
            {strings.copyingAfter}
          </p>
        )}
        <DropZone onFiles={(added) => void addFiles(added)} />
        <div className="page-set-entries">
          <button type="button" disabled={creating} onClick={() => setLinkDialog({ copied: null })}>
            {homeStrings.pageSet.saveFromLink}
          </button>
          <AddPageSet web={web} disabled={creating} />
        </div>
        <CopiedLinkRows web={web} disabled={creating} onFindAgain={(copied) => setLinkDialog({ copied })} />
        {leftOut.map((message, index) => (
          <p key={index} className="muted">
            {message}
          </p>
        ))}
        {(files.length > 0 || words !== null) && (
          <ul className="dropped-files">
            {files.map((dropped) => (
              <li key={dropped.key}>
                <span>
                  {dropped.address === undefined ? "📄" : "🌐"} {dropped.name}
                </span>
                {dropped.address !== undefined && <span className="muted web-address">{dropped.address}</span>}
                {dropped.problem === null && conversionTag(dropped.conversion, strings)}
                <button
                  type="button"
                  className="link-button"
                  disabled={creating}
                  onClick={() =>
                    setDrops((current) => ({ ...current, files: current.files.filter((f) => f.key !== dropped.key) }))
                  }
                >
                  {strings.remove}
                </button>
                {dropped.problem !== null && <span className="problem">{dropped.problem}</span>}
              </li>
            ))}
            {listed.map((link) => (
              <FoundItemRows key={link.link.key} listed={link} web={web} disabled={creating} />
            ))}
          </ul>
        )}
        {words !== null && <p className="muted">{homeStrings.webLink.total(words.words, words.uncounted)}</p>}

        <label className="field-label" htmlFor="session-name">
          {strings.nameLabel} <span className="muted">{strings.nameHint}</span>
        </label>
        <input
          id="session-name"
          className="text-input"
          value={name}
          placeholder={strings.namePlaceholder}
          disabled={creating}
          onChange={(event) => setTypedName(event.target.value)}
        />
        {nameProblem === null ? (
          <p className="muted">📁 {folderPath(home.sessionsRoot, name)}</p>
        ) : (
          // An untouched empty form isn't scolded for having no name yet.
          (typedName !== null || nameFrom !== undefined) && <p className="problem">{nameProblem}</p>
        )}

        <label className="field-label" htmlFor="session-directions">
          {strings.directionsLabel} <span className="muted">{strings.directionsHint}</span>
        </label>
        <textarea
          id="session-directions"
          className="text-input"
          rows={4}
          maxLength={maxDirectionsLength}
          value={directions}
          placeholder={strings.directionsPlaceholder}
          disabled={creating}
          onChange={(event) => setDirections(event.target.value)}
        />

        {words?.tooMany === true && <p className="warning">{homeStrings.webLink.tooMuch}</p>}
        <div className="form-footer">
          <ModelSelect value={model} disabled={creating} onChange={setModel} />
          <span className="muted">{strings.lockNote}</span>
          {modes.map((mode) => (
            <button
              key={mode}
              type="button"
              className="primary-button"
              disabled={!canStart}
              onClick={() => void start(mode)}
            >
              {strings.startWith[mode]}
            </button>
          ))}
        </div>
        {creating && <p className="muted">⏳ {creatingMessage(files, strings)}</p>}
        {createError !== null && <p className="problem">{createError}</p>}
      </form>
      {linkDialog !== null && (
        <SavePagesDialog
          onClose={() => setLinkDialog(null)}
          link={linkDialog.copied === null ? undefined : webLinkOf(linkDialog.copied)}
          onSaved={async (folder) => {
            web.addPageSet(await openPageSet(folder));
            // A Copy's link found again is now the Page set's.
            if (linkDialog.copied !== null) web.remove(linkDialog.copied.key);
            setLinkDialog(null);
          }}
        />
      )}
    </>
  );
}

// Asks the server about hashed files that need converting (only those can be in the cache already, or have a problem
// the server knows of), and gives the change its answer makes to the form's files.
async function checkFiles(toCheck: (DocumentRef & { key: number })[]): Promise<(drops: Drops) => Drops> {
  if (toCheck.length === 0) return (drops) => drops;
  const checked = await checkDocuments(toCheck.map(({ name, sha256 }) => ({ name, sha256 }))).catch(() => null);
  return (drops) => toCheck.reduce((next, { key }, index) => withCheck(next, key, checked?.[index]), drops);
}

// A Copy's original Documents as the form opens with them, keyed 0, 1, 2…
function keptFiles(prefill: CopyPrefill | undefined): DroppedFile[] {
  return (prefill?.files ?? []).map(({ name, sha256, address, words }, key) => ({
    key,
    name,
    file: null,
    ...(address === undefined ? {} : { address }),
    words: words ?? null,
    sha256,
    conversion: needsConverting(name) ? null : "none",
    problem: null,
  }));
}

function needsConverting(fileName: string): boolean {
  const type = documentTypeOf(fileName);
  return type !== null && isConverted(type);
}

type FormStrings = HomeStrings["form"];

function conversionTag(conversion: DroppedFile["conversion"], strings: FormStrings): ReactElement | null {
  if (conversion === null) return <span className="tag">{strings.checking}</span>;
  if (conversion === "cached") return <span className="tag">{strings.alreadyConverted}</span>;
  if (conversion === "needed") return <span className="tag">{strings.willBeConverted}</span>;
  return null;
}

// "Converting 2 new files, reusing 1…", or just saving when nothing needs converting.
function creatingMessage(files: DroppedFile[], strings: FormStrings): string {
  const converting = files.filter((dropped) => dropped.conversion === "needed").length;
  const reusing = files.filter((dropped) => dropped.conversion === "cached").length;
  return converting === 0 ? strings.saving : strings.converting(converting, reusing);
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
function withHash(drops: Drops, key: number, sha256: string | null, strings: FormStrings): Drops {
  const dropped = drops.files.find((f) => f.key === key);
  if (dropped === undefined) return drops; // removed while hashing
  if (sha256 === null) {
    const problem = dropped.problem ?? strings.unreadableFile;
    return { ...drops, files: drops.files.map((f) => (f.key === key ? { ...f, problem } : f)) };
  }
  const same = drops.files.find((f) => f.sha256 === sha256);
  if (same !== undefined) {
    return {
      files: drops.files.filter((f) => f.key !== key),
      leftOut: [...drops.leftOut, strings.sameContent(dropped.name, same.name)],
    };
  }
  // A file read as it is needs no check; one to convert waits for the server's.
  const conversion = needsConverting(dropped.name) ? null : "none";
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
