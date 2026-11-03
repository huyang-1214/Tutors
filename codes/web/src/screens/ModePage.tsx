import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { HomeData, Mode } from "../../../shared/schemas";
import { fetchHomeData } from "../api";
import { ModeLists } from "../components/ModeLists";
import { RestoreSessionDialog } from "../components/RestoreSessionDialog";
import { SessionsFolderBar } from "../components/SessionsFolderBar";
import { useStrings } from "../language";

// A Mode's page, where the learner picks what to study in it: the Sessions folder bar, the Mode's name with "↺ Restore"
// beside it, then every Session in the open Sessions folder grouped by where it stands in this Mode. Sessions are made
// on Home.
export function ModePage({ mode }: { mode: Mode }): ReactElement {
  const { home: strings, shell } = useStrings();
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [restoring, setRestoring] = useState(false);
  // Bumped after a Sessions folder change, to load the Sessions of the folder now open, and after a Delete.
  const [loads, setLoads] = useState(0);
  const reload = useCallback(() => setLoads((count) => count + 1), []);

  useEffect(() => {
    let current = true;
    fetchHomeData().then(
      (data) => {
        if (!current) return;
        setHome(data);
        setLoadFailed(false);
      },
      () => current && setLoadFailed(true),
    );
    return () => {
      current = false;
    };
  }, [loads]);

  const modeNames: Record<Mode, string> = { learn: shell.learnButton, grill: shell.grillButton };
  return (
    <div className="home">
      {home !== null && <SessionsFolderBar folders={home.sessionsFolders} onChanged={reload} />}
      <section className="hero">
        <div className="mode-heading">
          <h1>{modeNames[mode]}</h1>
          {home !== null && (
            <button type="button" className="link-button" onClick={() => setRestoring(true)}>
              {strings.lists.restore}
            </button>
          )}
        </div>
        <p className="muted">{strings.modeLines[mode]}</p>
      </section>
      {loadFailed && <p className="problem">{strings.homeLoadFailed}</p>}
      {home !== null && <ModeLists mode={mode} home={home} onChanged={reload} />}
      {restoring && home !== null && (
        <RestoreSessionDialog mode={mode} sessionsRoot={home.sessionsRoot} onClose={() => setRestoring(false)} />
      )}
    </div>
  );
}
