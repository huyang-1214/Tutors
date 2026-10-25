import { useCallback, useEffect, useState, type ReactElement } from "react";
import type { HomeData } from "../../../shared/schemas";
import { fetchHomeData } from "../api";
import { HomeLists } from "../components/HomeLists";
import { NewSessionForm } from "../components/NewSessionForm";
import { SessionsFolderBar } from "../components/SessionsFolderBar";

// The Grill home, "start first": the Sessions folder bar, the new-Session form, then the Sessions to continue and the
// recent ones.
export function HomePage(): ReactElement {
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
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

  return (
    <div className="home">
      {home !== null && <SessionsFolderBar folders={home.sessionsFolders} onChanged={reload} />}
      <section className="hero">
        <h1>What do you want to understand today?</h1>
        <p className="muted">Drop your documents, say what matters, and Grill will question you until it sticks.</p>
      </section>
      {loadFailed && <p className="problem">Couldn't reach the Learn &amp; Grill server. Is it running?</p>}
      {home !== null && (
        <>
          <NewSessionForm home={home} />
          <HomeLists home={home} onChanged={reload} />
        </>
      )}
    </div>
  );
}
