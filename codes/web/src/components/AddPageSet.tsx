// "📂 Add a Page set…" beside the new-Session form's link row: the Windows folder picker chooses a Page set's folder,
// and the server puts its pages into the fetched-pages store and lists them, so they join the Documents list (ticked,
// with their words and addresses) without fetching. At Start they go as found pages do, with the Page set's Web links.
import { useState, type ReactElement } from "react";
import { browseForPageSetFolder, openPageSet } from "../api";
import { useProblemOf, useStrings } from "../language";
import type { WebLinks } from "./WebLinks";

export function AddPageSet({ web, disabled }: { web: WebLinks; disabled: boolean }): ReactElement {
  const strings = useStrings().home.pageSet;
  const problemOf = useProblemOf();
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (): Promise<void> => {
    setWorking(true);
    setProblem(null);
    try {
      const folder = await browseForPageSetFolder();
      if (folder !== null) web.addPageSet(await openPageSet(folder));
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setWorking(false);
    }
  };

  return (
    <p className="page-set-add">
      <button type="button" disabled={disabled || working} onClick={() => void add()}>
        {strings.add}
      </button>
      {problem !== null && <span className="problem">{problem}</span>}
    </p>
  );
}
