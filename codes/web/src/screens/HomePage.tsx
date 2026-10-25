import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { CopyPrefill, HomeData, Mode } from "../../../shared/schemas";
import { fetchCopyPrefill, fetchHomeData, problemOf } from "../api";
import { HomeLists } from "../components/HomeLists";
import { NewSessionForm } from "../components/NewSessionForm";
import { SessionsFolderBar } from "../components/SessionsFolderBar";
import { useStrings } from "../language";

// A Mode's home, "start first": the Sessions folder bar, the new-Session form (starting this Mode), then the Sessions
// to continue and the recent ones. With `copyFrom` it is "Copy as new session": the form copies that Session, and the
// folder bar is hidden, since the copy goes beside its original.
export function HomePage({ mode, copyFrom }: { mode: Mode; copyFrom?: string }): ReactElement {
  const { home: strings, shell } = useStrings();
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [prefill, setPrefill] = useState<CopyPrefill | null>(null);
  // Kept as the error, so its message follows the Language.
  const [prefillFailure, setPrefillFailure] = useState<{ error: unknown } | null>(null);
  // Bumped after a Sessions folder change, to load the home of the folder now open, and after a Delete.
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

  useEffect(() => {
    if (copyFrom === undefined) return;
    let current = true;
    fetchCopyPrefill(copyFrom).then(
      (data) => current && setPrefill(data),
      (error: unknown) => current && setPrefillFailure({ error }),
    );
    return () => {
      current = false;
    };
  }, [copyFrom]);

  const copying = copyFrom !== undefined;
  return (
    <div className="home">
      {home !== null && !copying && <SessionsFolderBar folders={home.sessionsFolders} onChanged={reload} />}
      <section className="hero">
        <h1>{copying ? strings.copyHeroTitle : strings.heroTitle}</h1>
        <p className="muted">{strings.heroSubtitles[mode]}</p>
      </section>
      {loadFailed && <p className="problem">{strings.homeLoadFailed}</p>}
      {prefillFailure !== null && copyFrom !== undefined && (
        <p className="problem">
          {strings.prefillFailed(copyFrom, problemOf(prefillFailure.error, shell.serverNoAnswer))}
        </p>
      )}
      {home !== null && (
        <>
          {!copying ? (
            <NewSessionForm mode={mode} home={home} />
          ) : (
            prefill !== null && <NewSessionForm mode={mode} home={home} prefill={prefill} />
          )}
          <HomeLists mode={mode} home={home} copying={copying} onChanged={reload} />
        </>
      )}
    </div>
  );
}
