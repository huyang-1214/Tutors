// Commands either Mode sends, about the Session itself rather than one Mode's progress.
import { modeLockingIdeas } from "../../shared/modes";
import type { GlossaryTerm, KeyIdea, SharedCommand } from "../../shared/schemas";
import { maxSessionNameLength } from "../../shared/sessionName";
import { SessionRuleError } from "../errors";
import type { CommandHandler } from "./service";
import type { SessionStore } from "./store";

export function createSharedCommands(store: SessionStore): CommandHandler<SharedCommand> {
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
        // Terms are compared as the glossary merge compares them; a term may change only its case.
        const taken = session.glossary.some((other, otherIndex) => otherIndex !== index && sameTerm(other.term, term));
        if (taken) throw new SessionRuleError(`“${term}” is already in the glossary.`);
        await store.write({
          ...session,
          glossary: session.glossary.map((known, knownIndex) =>
            knownIndex === index ? { ...known, term, definition } : known,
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

      // The title is only shown, so any text will do; the folder name keeps the stricter rules.
      case "renameSession": {
        const session = await store.read(sessionId);
        const title = command.title.trim();
        if (title === "") throw new SessionRuleError("Give the Session a name.");
        if (title.length > maxSessionNameLength) {
          throw new SessionRuleError(`Keep the name to ${maxSessionNameLength} characters or fewer.`);
        }
        await store.write({ ...session, title });
        return;
      }
    }
  };
}

function sameTerm(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Where the glossary holds the term, named exactly as it stands, or a rule error.
function glossaryIndexOf(glossary: readonly GlossaryTerm[], term: string): number {
  const index = glossary.findIndex((known) => known.term === term);
  if (index === -1) throw new SessionRuleError(`There is no “${term}” in the glossary.`);
  return index;
}

// The ideas as sent, in that order. An idea keeps its sources; one without a known id is added, numbered after the
// highest id so far. A blank title drops the idea. An added idea that is reworded is looked up again on Start.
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
    const reworded = title !== known.title || description !== known.description;
    if (known.addedByYou === true && reworded) {
      return [{ id: known.id, title, description, sources: [], addedByYou: true }];
    }
    return [{ ...known, title, description }];
  });
}
