// Commands either Mode sends, about the Session itself rather than one Mode's progress.
import { modeLockingIdeas } from "../../shared/modes";
import {
  maxDirectionsLength,
  maxNoteLength,
  type GlossaryTerm,
  type KeyIdea,
  type Language,
  type Note,
  type Session,
  type SharedCommand,
} from "../../shared/schemas";
import { maxSessionNameLength } from "../../shared/sessionName";
import { stringsFor } from "../../shared/strings";
import { shownTexts } from "../../shared/translations";
import { SessionRuleError } from "../errors";
import type { CommandHandler } from "./service";
import type { SessionStore } from "./store";

// `language` is read when a rename or a Directions edit is refused: the title shares the Session name rules' messages.
// translateSession has its own handler (`translateSession.ts`).
export function createSharedCommands(
  store: SessionStore,
  language: () => Language,
): CommandHandler<Exclude<SharedCommand, { type: "translateSession" }>> {
  return async (sessionId, command) => {
    switch (command.type) {
      case "updateBriefing": {
        const session = await store.read(sessionId);
        if (session.briefing === undefined) throw new SessionRuleError("The Briefing isn't written yet.");
        // Progress is earned on the Key ideas as they stand once a Mode leaves its Briefing.
        const locking = modeLockingIdeas(await store.readGrill(sessionId), await store.readLearn(sessionId));
        if (locking !== null) {
          throw new SessionRuleError(
            `The key ideas are locked: ${locking === "grill" ? "Grill" : "Learn"} has gone past its Briefing.`,
          );
        }
        const ideas = editedIdeas(session.ideas, command.ideas);
        if (ideas.length === 0) throw new SessionRuleError("Keep at least one key idea.");
        await store.write({ ...session, ideas });
        return;
      }

      // The next Claude call reads the Session afresh, so the switch takes effect from that call.
      case "setModel": {
        const session = await store.read(sessionId);
        await store.write({ ...session, model: command.model });
        return;
      }

      case "editGlossaryTerm": {
        const session = await store.read(sessionId);
        const index = glossaryIndexOf(session.glossary, command.term);
        const term = command.newTerm.trim();
        const definition = command.definition.trim();
        if (term === "" || definition === "") throw new SessionRuleError("Give the term and its definition.");
        // Terms are compared as the glossary merge compares them, in every version; a term may change only its case.
        const taken = session.glossary.some(
          (other, otherIndex) =>
            otherIndex !== index && shownTexts("glossaryTerm", other).some((version) => sameTerm(version.term, term)),
        );
        if (taken) throw new SessionRuleError(`“${term}” is already in the glossary.`);
        const known = session.glossary[index] as GlossaryTerm;
        // Saved as shown: still Claude's entry, in whichever version the learner saw.
        const unchanged = shownTexts("glossaryTerm", known).some(
          (version) => version.term === term && version.definition === definition,
        );
        if (unchanged) return;
        // The learner's words now: never translated, so its Translations and Language go.
        const { writtenIn: _writtenIn, translations: _translations, ...rest } = known;
        await store.write({
          ...session,
          glossary: session.glossary.map((each, knownIndex) =>
            knownIndex === index ? { ...rest, term, definition, editedByYou: true } : each,
          ),
        });
        return;
      }

      case "deleteGlossaryTerm": {
        const session = await store.read(sessionId);
        const index = glossaryIndexOf(session.glossary, command.term);
        await store.write({ ...session, glossary: session.glossary.filter((_, knownIndex) => knownIndex !== index) });
        return;
      }

      case "addNote": {
        const session = await store.read(sessionId);
        const note = checkedNote(session, command.text, command.ideaId);
        const lastNumber = Math.max(0, ...session.notes.map(({ id }) => Number(id.slice(1))));
        await store.write({
          ...session,
          notes: [...session.notes, { id: `n${lastNumber + 1}`, ...note, createdAt: new Date().toISOString() }],
        });
        return;
      }

      // A note keeps its id and when it was written; its text and the idea it is pinned to change.
      case "editNote": {
        const session = await store.read(sessionId);
        const index = noteIndexOf(session.notes, command.noteId);
        const note = checkedNote(session, command.text, command.ideaId);
        await store.write({
          ...session,
          notes: session.notes.map((known, knownIndex) => {
            if (knownIndex !== index) return known;
            const { ideaId: _unpinned, ...rest } = known;
            return { ...rest, ...note };
          }),
        });
        return;
      }

      case "deleteNote": {
        const session = await store.read(sessionId);
        const index = noteIndexOf(session.notes, command.noteId);
        await store.write({ ...session, notes: session.notes.filter((_, knownIndex) => knownIndex !== index) });
        return;
      }

      // The title is only shown, so any text will do; the folder name keeps the stricter rules.
      case "writeFiles": {
        await store.writeFiles(sessionId);
        return;
      }

      case "renameSession": {
        const session = await store.read(sessionId);
        const title = command.title.trim();
        const nameRules = stringsFor(language()).home.nameRules;
        if (title === "") throw new SessionRuleError(nameRules.empty);
        if (title.length > maxSessionNameLength) throw new SessionRuleError(nameRules.tooLong(maxSessionNameLength));
        await store.write({ ...session, title });
        return;
      }

      // Queued behind any running Claude call, so that call finishes on the Directions it started with. The next
      // call reads the Session afresh; each Mode's conversation is told once of the change (`directionsChangedLine`).
      case "setDirections": {
        const session = await store.read(sessionId);
        const directions = command.directions.trim();
        if (directions.length > maxDirectionsLength) {
          throw new SessionRuleError(stringsFor(language()).home.form.directionsTooLong(maxDirectionsLength));
        }
        if (directions === session.directions) return;
        await store.write({ ...session, directions, directionsChangedAt: new Date().toISOString() });
        return;
      }
    }
  };
}

function sameTerm(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// A note's text, trimmed, and the Key idea it is pinned to, if any; or a rule error.
function checkedNote(session: Session, text: string, ideaId: string | undefined): Pick<Note, "text" | "ideaId"> {
  const trimmed = text.trim();
  if (trimmed === "") throw new SessionRuleError("Write the note first.");
  if (trimmed.length > maxNoteLength) {
    throw new SessionRuleError(`Keep the note to ${maxNoteLength} characters or fewer.`);
  }
  if (ideaId === undefined) return { text: trimmed };
  if (!session.ideas.some(({ id }) => id === ideaId)) throw new SessionRuleError(`There is no key idea ${ideaId}.`);
  return { text: trimmed, ideaId };
}

function noteIndexOf(notes: readonly Note[], noteId: string): number {
  const index = notes.findIndex(({ id }) => id === noteId);
  if (index === -1) throw new SessionRuleError(`There is no note ${noteId}.`);
  return index;
}

// Where the glossary holds the term, named exactly as it stands in any version (the learner may have seen a
// Translation), or a rule error.
function glossaryIndexOf(glossary: readonly GlossaryTerm[], term: string): number {
  const index = glossary.findIndex((known) =>
    shownTexts("glossaryTerm", known).some((version) => version.term === term),
  );
  if (index === -1) throw new SessionRuleError(`There is no “${term}” in the glossary.`);
  return index;
}

// The ideas as sent, in that order. An idea keeps its sources; one without a known id is added, numbered after the
// highest id so far. A blank title drops the idea. An idea sent as it is shown in some Language (the web app sends
// what the learner sees, translated or not) is unchanged. Claude's idea reworded becomes the learner's: never
// translated, so its Translations and Language go. An added idea that is reworded is looked up again on Start.
function editedIdeas(
  current: readonly KeyIdea[],
  edits: Extract<SharedCommand, { type: "updateBriefing" }>["ideas"],
): KeyIdea[] {
  let lastNumber = Math.max(0, ...current.map((idea) => Number(idea.id.slice(1))));
  return edits.flatMap((edit): KeyIdea[] => {
    const title = edit.title.trim();
    const description = edit.description.trim();
    if (title === "") return [];
    const known = current.find((idea) => idea.id === edit.id);
    if (known === undefined) {
      return [{ id: `i${++lastNumber}`, title, description, sources: [], addedByYou: true }];
    }
    const reworded = !shownTexts("idea", known).some(
      (version) => version.title.trim() === title && version.description.trim() === description,
    );
    if (!reworded) return [known];
    if (known.addedByYou === true) return [{ id: known.id, title, description, sources: [], addedByYou: true }];
    const { writtenIn: _writtenIn, translations: _translations, ...rest } = known;
    return [{ ...rest, title, description, rewordedByYou: true }];
  });
}
