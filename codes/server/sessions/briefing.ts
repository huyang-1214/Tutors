// The Briefing as both Modes start from it: the first Mode to start writes it; accepting it looks up the Key ideas the
// learner added, whichever Mode accepts.
import type { Language, Session } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import type { ModeSteps } from "../claude/modeSteps";
import type { CommandContext } from "./service";
import type { SessionStore } from "./store";

// Writes the Briefing in the Mode's conversation and saves it on the Session. Returns the conversation it started.
export async function writeBriefing(
  store: SessionStore,
  tutor: Pick<ModeSteps, "brief">,
  sessionId: string,
  session: Session,
  context: CommandContext,
  // The Language Setting, read when the busy message is shown.
  language: () => Language,
): Promise<string> {
  context.setBusy(stringsFor(language()).server.busy.readingDocuments);
  const briefed = await tutor.brief({ session, sessionFolder: store.sessionFolder(sessionId), signal: context.signal });
  await store.write({
    ...session,
    briefing: { summary: briefed.summary },
    ideas: briefed.ideas,
    glossary: briefed.glossary,
  });
  return briefed.sdkSessionId;
}

export type LookedUp = {
  session: Session;
  // The Mode's conversation after the lookup (unchanged when there was nothing to look up).
  sdkSessionId: string | undefined;
  // False while an added idea is "not in documents": the Mode stays at its Briefing so the learner can keep it
  // (Start again) or remove it.
  allFound: boolean;
};

// An added idea is looked up once; one the Documents don't cover stays flagged, and Start again keeps it. The Session
// is saved with what was found; the caller saves the Mode's conversation id.
export async function lookUpAddedIdeas(
  store: SessionStore,
  tutor: Pick<ModeSteps, "findSources">,
  sessionId: string,
  session: Session,
  sdkSessionId: string | undefined,
  context: CommandContext,
  language: () => Language,
): Promise<LookedUp> {
  const added = session.ideas.filter((idea) => idea.addedByYou && idea.sources.length === 0 && !idea.notInDocuments);
  if (added.length === 0) return { session, sdkSessionId, allFound: true };
  context.setBusy(stringsFor(language()).server.busy.lookingForIdeas);
  const found = await tutor.findSources({
    session,
    sessionFolder: store.sessionFolder(sessionId),
    sdkSessionId,
    ideas: added,
    signal: context.signal,
  });
  const sourcesOf = new Map(found.sources.map(({ ideaId, sources }) => [ideaId, sources]));
  const saved = await store.write({
    ...session,
    ideas: session.ideas.map((idea) => {
      const sources = sourcesOf.get(idea.id);
      if (sources === undefined) return idea;
      return sources.length > 0 ? { ...idea, sources } : { ...idea, notInDocuments: true };
    }),
  });
  return {
    session: saved,
    sdkSessionId: found.sdkSessionId,
    allFound: found.sources.every(({ sources }) => sources.length > 0),
  };
}
