// "💾 Save pages from a link…", on the Welcome page and in the new-Session form: the link row in a dialog (the
// address, its Reach, the page limit, Find pages, progress and Cancel, then the found pages with their tick boxes),
// ending in "💾 Save to a folder…". Saves a Page set; no Session is made. `onSaved` (the form's) is told the saved
// Page set's folder, to add it to the form; without it the dialog stays open on what was saved.
import type { ReactElement } from "react";
import type { WebLink } from "../../../shared/schemas";
import { useStrings } from "../language";
import { Dialog } from "./Dialog";
import { SavePageSetButton, SavePageSetPanel, useSavePageSet } from "./SavePageSet";
import { anyFound, FoundItemRows, listedLinks, useWebLinks, WebLinkRow } from "./WebLinks";

export function SavePagesDialog({
  link,
  onClose,
  onSaved,
}: {
  // The link the row is filled with (a Copy's, found again), with its Reach.
  link?: WebLink;
  onClose: () => void;
  onSaved?: (folder: string) => Promise<void>;
}): ReactElement {
  const { home, shell } = useStrings();
  const strings = home.pageSet;
  const web = useWebLinks([], link);
  const listed = listedLinks(web.links, []);
  const saving = useSavePageSet(listed, onSaved);

  return (
    <Dialog title={strings.dialogTitle} onCancel={onClose} className="save-pages-dialog">
      <button type="button" className="link-button dialog-close" title={shell.close} onClick={onClose}>
        ✕
      </button>
      <p className="muted">{onSaved === undefined ? strings.dialogNote : strings.dialogNoteInForm}</p>
      <WebLinkRow web={web} disabled={saving.working} />
      {anyFound(listed) && (
        <ul className="dropped-files">
          {listed.map((link) => (
            <FoundItemRows key={link.link.key} listed={link} web={web} disabled={saving.working} />
          ))}
        </ul>
      )}
      <div className="form-footer">
        <SavePageSetButton saving={saving} disabled={web.running !== null} />
      </div>
      <SavePageSetPanel saving={saving} />
    </Dialog>
  );
}
