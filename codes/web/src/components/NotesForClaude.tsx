import { useState, type ReactElement } from "react";
import { maxNoteLength, type KeyIdea, type Note, type Session, type SessionView } from "../../../shared/schemas";
import { useStrings } from "../language";
import type { LiveSession } from "../useSession";
import { MathText } from "./MathText";

// A note being written: a new one (no `noteId`), or an edit. `text` prefills the editor.
export type NoteDraft = { noteId?: string; text: string; ideaId?: string };

// "Notes for Claude" in Learn: corrections Claude follows in every later Lesson and answer, each for all lessons or
// pinned to one Key idea. `draft` is the note being written, which the page can open too ("📌 Add as note");
// `firstIdeaId` (the open Lesson's idea) leads the "Applies to" choices.
export function NotesForClaude({
  session,
  busy,
  send,
  draft,
  onDraft,
  firstIdeaId,
}: {
  session: Session;
  busy: SessionView["busy"];
  send: LiveSession["send"];
  draft: NoteDraft | null;
  onDraft: (draft: NoteDraft | null) => void;
  firstIdeaId?: string;
}): ReactElement {
  const notesText = useStrings().learn.notes;
  const titleOf = (ideaId: string) => session.ideas.find(({ id }) => id === ideaId)?.title ?? ideaId;
  const remove = (note: Note) => void send({ type: "deleteNote", noteId: note.id });
  return (
    <section className="notes-for-claude">
      <div className="side-questions-header">
        <h3>{notesText.heading}</h3>
        <button type="button" className="link-button" disabled={draft !== null} onClick={() => onDraft({ text: "" })}>
          {notesText.add}
        </button>
      </div>
      <p className="muted">{notesText.help}</p>
      {draft !== null && (
        <NoteEditor
          key={draft.noteId ?? "new"}
          draft={draft}
          ideas={orderedIdeas(session.ideas, firstIdeaId)}
          busy={busy}
          send={send}
          onDone={() => onDraft(null)}
        />
      )}
      {session.notes.length === 0 && draft === null ? (
        <p className="muted">{notesText.none}</p>
      ) : (
        <ul className="notes">
          {session.notes.map((note) => (
            <li key={note.id}>
              <MathText text={note.text} glossary={session.glossary} />
              <div className="note-footer muted">
                <span>
                  {note.ideaId === undefined ? (
                    notesText.allLessons
                  ) : (
                    <>
                      {notesText.only}
                      <MathText text={titleOf(note.ideaId)} />
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className="link-button"
                  title={notesText.edit}
                  disabled={busy !== null}
                  onClick={() => onDraft({ noteId: note.id, text: note.text, ideaId: note.ideaId })}
                >
                  ✎
                </button>
                <button
                  type="button"
                  className="link-button"
                  title={notesText.delete}
                  disabled={busy !== null}
                  onClick={() => remove(note)}
                >
                  🗑
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// The note's text and the idea it applies to. It stays open until the server takes the note, so a refused one loses
// nothing.
function NoteEditor({
  draft,
  ideas,
  busy,
  send,
  onDone,
}: {
  draft: NoteDraft;
  ideas: KeyIdea[];
  busy: SessionView["busy"];
  send: LiveSession["send"];
  onDone: () => void;
}): ReactElement {
  const { learn, shell } = useStrings();
  const notesText = learn.notes;
  const [text, setText] = useState(draft.text);
  const [ideaId, setIdeaId] = useState(draft.ideaId ?? "");
  const pinned = ideaId === "" ? {} : { ideaId };
  async function save() {
    const sent =
      draft.noteId === undefined
        ? await send({ type: "addNote", text, ...pinned })
        : await send({ type: "editNote", noteId: draft.noteId, text, ...pinned });
    if (sent !== null) onDone();
  }
  return (
    <div className="note-editor">
      <textarea
        className="text-input"
        rows={4}
        maxLength={maxNoteLength}
        aria-label={notesText.editorLabel}
        placeholder={notesText.placeholder}
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <label>
        {notesText.appliesTo}{" "}
        <select className="text-input" value={ideaId} onChange={(event) => setIdeaId(event.target.value)}>
          <option value="">{notesText.allLessons}</option>
          {ideas.map((idea) => (
            <option key={idea.id} value={idea.id}>
              {notesText.only + idea.title}
            </option>
          ))}
        </select>
      </label>
      <div className="question-actions">
        <button type="button" className="link-button" onClick={onDone}>
          {shell.cancel}
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={busy !== null || text.trim() === ""}
          onClick={() => void save()}
        >
          {shell.save}
        </button>
      </div>
    </div>
  );
}

// The open Lesson's idea first, then the rest in Briefing order.
function orderedIdeas(ideas: readonly KeyIdea[], firstIdeaId: string | undefined): KeyIdea[] {
  const first = ideas.filter(({ id }) => id === firstIdeaId);
  return [...first, ...ideas.filter(({ id }) => id !== firstIdeaId)];
}
