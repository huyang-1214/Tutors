import { useEffect, useState, type ReactElement } from "react";
import type { HomeData } from "../../../shared/schemas";
import { fetchHomeData } from "../api";
import { NewSessionForm } from "../components/NewSessionForm";

// The Grill home. The Session lists arrive with later tickets.
export function HomePage(): ReactElement {
  const [home, setHome] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let current = true;
    fetchHomeData().then(
      (data) => current && setHome(data),
      () => current && setLoadFailed(true),
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <div className="home">
      <section className="hero">
        <h1>What do you want to understand today?</h1>
        <p className="muted">Drop your documents, say what matters, and Grill will question you until it sticks.</p>
      </section>
      {loadFailed && <p className="problem">Couldn't reach the Learn &amp; Grill server. Is it running?</p>}
      {home !== null && <NewSessionForm home={home} />}
    </div>
  );
}
