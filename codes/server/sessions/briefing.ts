// The Briefing as both Modes start from it: the first Mode to start writes it; accepting it looks up the Key ideas the
// learner added, whichever Mode accepts.
import type { GlossaryTerm, Language, Session } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import { withAdditionIn } from "../../shared/translationAdditions";
import { overlaySession, shownTexts } from "../../shared/translations";
import type { ModeSteps } from "../claude/modeSteps";
import { mergeGlossary } from "../claude/stepCaller";
import { conversationAfter, conversationOf, type Conversation } from "./conversation";
import type { CommandContext } from "./service";
import type { SessionStore } from "./store";

export type Briefed = {
  // The Session with the Briefing, its Key ideas and glossary on it, not yet saved.
  session: Session;
  // The Mode's conversation the Briefing started.
  sdkSessionId: string;
};

// Writes the Briefing in the Mode's conversation. The caller saves the Session with the Mode's progress, together.
export async function writeBriefing(
  store: SessionStore,
  tutor: Pick<ModeSteps, "brief">,
  sessionId: string,
  session: Session,
  context: CommandContext,
  // The Language Setting, read when the busy message is shown.
  language: () => Language,
): Promise<Briefed> {
  context.setBusy(stringsFor(language()).server.busy.readingDocuments);
  const briefed = await tutor.brief({ session, sessionFolder: store.sessionFolder(sessionId), signal: context.signal });
  return {
    session: {
      ...session,
      briefing: { summary: briefed.summary, writtenIn: briefed.writtenIn },
      ideas: briefed.ideas,
      glossary: glossaryWith(session.glossary, briefed.glossary),
    },
    sdkSessionId: briefed.sdkSessionId,
  };
}

// New terms join the glossary unless it has the term already in any version (as written, or as shown in either
// Language), compared case-insensitively.
export function glossaryWith(glossary: readonly GlossaryTerm[], added: readonly GlossaryTerm[]): GlossaryTerm[] {
  const key = (term: string) => term.trim().toLowerCase();
  const known = new Set(glossary.flatMap((entry) => shownTexts("glossaryTerm", entry).map(({ term }) => key(term))));
  const unknown = added.filter(({ term }) => !known.has(key(term)));
  return mergeGlossary(glossary, unknown);
}

// The Briefing with the simpler version of its summary, written in the Language: kept on the Briefing's version in it
// (see `withAdditionIn`), the summary as it is.
export function withSimplerSummary(
  session: Session,
  simpler: string,
  language: Language,
): NonNullable<Session["briefing"]> {
  const { briefing } = session;
  if (briefing === undefined) throw new Error("The Briefing isn't written yet.");
  return withAdditionIn("briefing", briefing, { ...briefing, simplerSummary: simpler }, language);
}

export type LookedUp = {
  // The Session with what was found, not yet saved: the very Session given when there was nothing to look up.
  session: Session;
  // The Mode's conversation after the lookup (unchanged when there was nothing to look up).
  conversation: Conversation;
  // False while an added idea is "not in documents": the Mode stays at its Briefing so the learner can keep it
  // (Start again) or remove it.
  allFound: boolean;
};

// An added idea is looked up once; one the Documents don't cover stays flagged, and Start again keeps it. The caller
// saves the Session with the Mode's conversation, together, before any other Claude call.
export async function lookUpAddedIdeas(
  store: SessionStore,
  tutor: Pick<ModeSteps, "findSources">,
  sessionId: string,
  session: Session,
  // The Mode's progress, whose conversation the lookup continues.
  progress: Conversation,
  context: CommandContext,
  language: () => Language,
): Promise<LookedUp> {
  const added = session.ideas.filter((idea) => idea.addedByYou && idea.sources.length === 0 && !idea.notInDocuments);
  if (added.length === 0) return { session, conversation: conversationOf(progress), allFound: true };
  context.setBusy(stringsFor(language()).server.busy.lookingForIdeas);
  const found = await tutor.findSources({
    // As the learner sees it: a fresh conversation is told the Key ideas.
    session: overlaySession(session, language()),
    sessionFolder: store.sessionFolder(sessionId),
    ...conversationOf(progress),
    ideas: added,
    signal: context.signal,
  });
  const sourcesOf = new Map(found.sources.map(({ ideaId, sources }) => [ideaId, sources]));
  return {
    session: {
      ...session,
      ideas: session.ideas.map((idea) => {
        const sources = sourcesOf.get(idea.id);
        if (sources === undefined) return idea;
        return sources.length > 0 ? { ...idea, sources } : { ...idea, notInDocuments: true };
      }),
    },
    conversation: conversationAfter(session, found.sdkSessionId),
    allFound: found.sources.every(({ sources }) => sources.length > 0),
  };
}
