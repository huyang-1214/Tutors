import { useState, type ReactElement } from "react";
import type { GlossaryTerm } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// The Session glossary. Editable, each term can be reworded or deleted (without confirm); terms are never added by
// hand, only by Claude.
export function GlossaryList({
  glossary,
  editable,
}: {
  glossary: readonly GlossaryTerm[];
  editable?: { busy: boolean; send: LiveSession["send"] };
}): ReactElement {
  const strings = useStrings().shell.glossary;
  // The term being edited, by its current name.
  const [editing, setEditing] = useState<string | null>(null);
  if (glossary.length === 0) return <p className="muted">{strings.empty}</p>;
  return (
    <dl className="glossary-list">
      {glossary.map(({ term, definition }) =>
        editable !== undefined && editing === term ? (
          <TermEditor
            key={term}
            term={term}
            definition={definition}
            busy={editable.busy}
            onCancel={() => setEditing(null)}
            // The edit stays open until the server has taken it, so a refused one loses nothing.
            onSave={async (newTerm, newDefinition) => {
              const next = await editable.send({ type: "editGlossaryTerm", term, newTerm, definition: newDefinition });
              if (next !== null) setEditing(null);
            }}
          />
        ) : (
          <div key={term}>
            <dt>
              <MathText text={term} />
              {editable !== undefined && (
                <span className="glossary-actions">
                  <button
                    type="button"
                    className="link-button"
                    title={strings.edit}
                    disabled={editable.busy}
                    onClick={() => setEditing(term)}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="link-button"
                    title={strings.delete}
                    disabled={editable.busy}
                    onClick={() => void editable.send({ type: "deleteGlossaryTerm", term })}
                  >
                    🗑
                  </button>
                </span>
              )}
            </dt>
            <dd>
              <MathText text={definition} />
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

function TermEditor({
  term,
  definition,
  busy,
  onCancel,
  onSave,
}: {
  term: string;
  definition: string;
  busy: boolean;
  onCancel: () => void;
  onSave: (term: string, definition: string) => Promise<void>;
}): ReactElement {
  const strings = useStrings().shell;
  const [draftTerm, setDraftTerm] = useState(term);
  const [draftDefinition, setDraftDefinition] = useState(definition);
  const blank = draftTerm.trim() === "" || draftDefinition.trim() === "";
  return (
    <div className="glossary-editor">
      <input
        className="text-input"
        aria-label={strings.glossary.term}
        value={draftTerm}
        onChange={(event) => setDraftTerm(event.target.value)}
      />
      <textarea
        className="text-input"
        aria-label={strings.glossary.definition}
        rows={3}
        value={draftDefinition}
        onChange={(event) => setDraftDefinition(event.target.value)}
      />
      <div className="question-actions">
        <button type="button" onClick={onCancel}>
          {strings.cancel}
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={blank || busy}
          onClick={() => void onSave(draftTerm, draftDefinition)}
        >
          {strings.save}
        </button>
      </div>
    </div>
  );
}
