import type { ReactElement } from "react";

// The Grill home. The new-Session form and the Session lists arrive with later tickets.
export function HomePage(): ReactElement {
  return (
    <div className="home">
      <section className="hero">
        <h1>What do you want to understand today?</h1>
        <p className="muted">Drop your documents, say what matters, and Grill will question you until it sticks.</p>
      </section>
    </div>
  );
}
