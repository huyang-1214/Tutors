import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { CopyPrefill, HomeData } from "../../../shared/schemas";
import { ApiError, fetchCopyPrefill, fetchHomeData } from "../api";
import { HomeLists } from "../components/HomeLists";
import { NewSessionForm } from "../components/NewSessionForm";
import { SessionsFolderBar } from "../components/SessionsFolderBar";

// The Grill home, "start first": the Sessions folder bar, the new-Session form, then the Sessions to continue and the
// recent ones. With `copyFrom` it is "Copy as new session": the form copies that Session, and the folder bar is
// hidden, since the copy goes beside its original.
export function HomePage({ copyFrom }: { copyFrom?: string }): ReactElement {
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [prefill, setPrefill] = useState<CopyPrefill | null>(null);
  const [prefillProblem, setPrefillProblem] = useState<string | null>(null);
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
      (error: unknown) =>
        current && setPrefillProblem(error instanceof ApiError ? error.message : "The server didn't respond."),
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
        <h1>{copying ? "Copy as new session" : "What do you want to understand today?"}</h1>
        <p className="muted">Drop your documents, say what matters, and Grill will question you until it sticks.</p>
      </section>
      {loadFailed && <p className="problem">Couldn't reach the Learn &amp; Grill server. Is it running?</p>}
      {prefillProblem !== null && (
        <p className="problem">
          Couldn't load “{copyFrom}” to copy: {prefillProblem}
        </p>
      )}
      {home !== null && (
        <>
          {!copying ? (
            <NewSessionForm home={home} />
          ) : (
            prefill !== null && <NewSessionForm home={home} prefill={prefill} />
          )}
          <HomeLists home={home} onChanged={reload} />
        </>
      )}
    </div>
  );
}
