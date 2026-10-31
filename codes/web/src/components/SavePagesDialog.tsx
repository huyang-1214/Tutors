// "💾 Save pages from a link…" on the Welcome page: the new-Session form's link row in a dialog (the address, its
// Reach, the page limit, Find pages, progress and Cancel, then the found pages with their tick boxes), ending in
// "💾 Save to a folder…". Saves a Page set; no Session is made.
import type { ReactElement } from "react";
import { useStrings } from "../language";
import { Dialog } from "./Dialog";
import { SavePageSetButton, SavePageSetPanel, useSavePageSet } from "./SavePageSet";
import { FoundItemRows, listedLinks, useWebLinks, WebLinkRow } from "./WebLinks";

export function SavePagesDialog({ onClose }: { onClose: () => void }): ReactElement {
  const { home, shell } = useStrings();
  const strings = home.pageSet;
  const web = useWebLinks([]);
  const listed = listedLinks(web.links, []);
  const pageSet = useSavePageSet(listed);
  const pagesListed = listed.some(({ link }) => link.ended !== null);

  return (
    <Dialog title={strings.dialogTitle} onCancel={onClose} className="save-pages-dialog">
      <button type="button" className="link-button dialog-close" title={shell.close} onClick={onClose}>
        ✕
      </button>
      <p className="muted">{strings.dialogNote}</p>
      <WebLinkRow web={web} disabled={pageSet.working} />
      {pagesListed && (
        <ul className="dropped-files">
          {listed.map((link) => (
            <FoundItemRows key={link.link.key} listed={link} web={web} disabled={pageSet.working} />
          ))}
        </ul>
      )}
      <div className="form-footer">
        <SavePageSetButton pageSet={pageSet} label={strings.saveToFolder} disabled={web.running !== null} />
      </div>
      <SavePageSetPanel pageSet={pageSet} />
    </Dialog>
  );
}
