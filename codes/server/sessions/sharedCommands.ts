// Commands either Mode sends, about the Session itself rather than one Mode's progress.
import type { KeyIdea, SharedCommand } from "../../shared/schemas";
import { SessionRuleError } from "../errors";
import type { CommandHandler } from "./service";
import type { SessionStore } from "./store";

export function createSharedCommands(store: SessionStore): CommandHandler<SharedCommand> {
  return async (sessionId, command) => {
    switch (command.type) {
      case "updateBriefing": {
        const session = await store.read(sessionId);
        const grill = await store.readGrill(sessionId);
        if (session.briefing === undefined || grill === null) {
          throw new SessionRuleError("The Briefing isn't written yet.");
        }
        // Progress is earned on the Key ideas as they stand once a Mode leaves its Briefing.
        if (grill.stage !== "briefing") {
          throw new SessionRuleError("The key ideas are locked: Grill has gone past its Briefing.");
        }
        const ideas = editedIdeas(session.ideas, command.ideas);
        if (ideas.length === 0) throw new SessionRuleError("Keep at least one key idea.");
        await store.write({ ...session, ideas });
        return;
      }
    }
  };
}

// The ideas as sent, in that order. An idea keeps its sources; one without a known id is added, numbered after the
// highest id so far. A blank title drops the idea. An added idea that is reworded is looked up again on Start.
function editedIdeas(current: readonly KeyIdea[], edits: SharedCommand["ideas"]): KeyIdea[] {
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
