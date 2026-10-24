import type { ReactElement } from "react";
import type { GlossaryTerm } from "../../../shared/schemas";
import { MathText } from "./MathText";

// The Session glossary, read-only. Editing and deleting terms arrive with Side questions.
export function GlossaryList({ glossary }: { glossary: readonly GlossaryTerm[] }): ReactElement {
  if (glossary.length === 0) return <p className="muted">No terms yet. Claude adds them as jargon comes up.</p>;
  return (
    <dl className="glossary-list">
      {glossary.map(({ term, definition }) => (
        <div key={term}>
          <dt>
            <MathText text={term} />
          </dt>
          <dd>
            <MathText text={definition} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
