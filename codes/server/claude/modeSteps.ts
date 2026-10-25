// The steps both Modes take the same way, each in the Mode's own Claude conversation with its own instructions: the
// Briefing (written by whichever Mode starts first), looking up the Key ideas the learner added, "Say that again,
// simpler" and Compact.
import type { GlossaryTerm, KeyIdea, Language, Mode, Session, SourceLocation } from "../../shared/schemas";
import { instructionsIn } from "./instructions";
import { directionsLine, documentLine, freshContext, ideaLine } from "./promptLines";
import {
  briefReplySchema,
  findSourcesReplySchema,
  simplifyReplySchema,
  type BriefReply,
  type FindSourcesReply,
} from "./replySchemas";
import type { ClaudeRunner } from "./runner";
import { callStep, claudeEffort, mergeGlossary } from "./stepCaller";

export type TutorCall = {
  session: Session;
  sessionFolder: string;
  // Aborts the call when its command is cancelled.
  signal?: AbortSignal;
};

// Every step after the Briefing continues the Mode's Claude conversation; with none (after Start over, or for the
// Mode that didn't write the Briefing), it starts a fresh one, told the Session's Directions, Documents and Key ideas
// first.
export type ConversationCall = TutorCall & { sdkSessionId?: string };

export type Briefed = {
  summary: string;
  ideas: KeyIdea[];
  // The Session glossary with the Briefing's terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type FoundSources = {
  // Every idea asked about, with an empty list when the Documents don't cover it.
  sources: { ideaId: string; sources: SourceLocation[] }[];
  sdkSessionId: string;
};

export type Simplified = {
  simpler: string;
  sdkSessionId: string;
};

export type ModeSteps = {
  brief(call: TutorCall): Promise<Briefed>;
  findSources(call: ConversationCall & { ideas: readonly KeyIdea[] }): Promise<FoundSources>;
  // The text said again for a newcomer by the wait-what skill, which reads the Session glossary file.
  simplify(call: ConversationCall & { text: string }): Promise<Simplified>;
  // Runs /compact on the Mode's conversation and returns the conversation id to keep.
  compact(call: TutorCall & { sdkSessionId: string }): Promise<{ sdkSessionId: string }>;
};

// How a Mode talks to Claude: its instruction file, and the command its new conversations start with, if any.
export type ModeSetup = { mode: Mode; instructions: string; newConversationCommand?: string };

// `language` is read as each call is made, so a switch changes the next call and never a running one.
export function createModeSteps(
  runner: ClaudeRunner,
  { mode, instructions, newConversationCommand }: ModeSetup,
  language: () => Language,
): ModeSteps {
  return {
    // The Briefing starts the Mode's Claude conversation.
    async brief({ session, sessionFolder, signal }) {
      const fileNames = session.files.map(({ name }) => name);
      const { reply, sdkSessionId } = await callStep(runner, {
        step: "brief",
        context: { directions: session.directions, documents: fileNames.map((name) => ({ name })) },
        prompt: [
          "Step: briefing.",
          directionsLine(session),
          "Documents:",
          ...session.files.map(documentLine),
          "Read every document, then return:",
          "- summary: 3 to 6 sentences on what the documents are about and why they matter, for a newcomer, shaped by the directions.",
          "- ideas: 5 to 12 key ideas the learner must understand, most important first for the directions. Each has a title, a one-sentence description and at least one source location.",
          "- glossary: the documents' key terms, each with a plain-words definition and its location.",
        ].join("\n"),
        replySchema: briefReplySchema,
        fileNames,
        softCheckReply: (reply) => unknownDocumentsProblem(reply, fileNames),
        mode,
        sessionFolder,
        model: session.model,
        language: language(),
        instructions,
        signal,
        newConversationCommand,
      });
      return {
        summary: reply.summary,
        ideas: reply.ideas.map((idea, index) => ({ id: `i${index + 1}`, ...idea })),
        glossary: mergeGlossary(session.glossary, reply.glossary),
        sdkSessionId,
      };
    },

    async findSources({ session, sessionFolder, sdkSessionId, signal, ideas }) {
      const ideaIds = ideas.map(({ id }) => id);
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "findSources",
        context: { ideas: ideas.map(({ id, title, description }) => ({ id, title, description })) },
        prompt: [
          "Step: sources.",
          "The learner added these key ideas. For each, find where the documents support it.",
          ...ideas.map(ideaLine),
          "Return every idea with its source locations; give an empty list when the documents don't cover it.",
        ].join("\n"),
        replySchema: findSourcesReplySchema,
        fileNames: session.files.map(({ name }) => name),
        checkReply: (reply) => askedIdeasProblem(reply, ideaIds),
        mode,
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions,
        signal,
        freshContext: freshContext(session),
        newConversationCommand,
      });
      return { sources: reply.ideas, sdkSessionId: conversation };
    },

    // wait-what runs only when the prompt starts with its command, so nothing may come before it: not even the
    // Mode's own command for a new conversation.
    async simplify({ session, sessionFolder, sdkSessionId, signal, text }) {
      const { reply, sdkSessionId: conversation } = await callStep(runner, {
        step: "simplify",
        context: { text },
        prompt: `/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n${text}`,
        replySchema: simplifyReplySchema,
        fileNames: session.files.map(({ name }) => name),
        mode,
        sessionFolder,
        model: session.model,
        language: language(),
        sdkSessionId,
        instructions,
        signal,
        freshContext: freshContext(session),
      });
      return { simpler: reply.simpler, sdkSessionId: conversation };
    },

    // Not a step: no prompt of its own, no reply schema and no retry.
    async compact({ session, sessionFolder, sdkSessionId, signal }) {
      const current = language();
      return runner.compact({
        mode,
        sessionFolder,
        model: session.model,
        language: current,
        sdkSessionId,
        instructions: instructionsIn(current, instructions),
        effort: claudeEffort,
        signal,
      });
    },
  };
}

// Every idea asked about, once, and no other.
function askedIdeasProblem(reply: FindSourcesReply, ideaIds: readonly string[]): string | null {
  const given = reply.ideas.map(({ ideaId }) => ideaId);
  const exact = given.length === ideaIds.length && ideaIds.every((id) => given.includes(id));
  if (exact) return null;
  return `give sources for exactly ${ideaIds.join(", ")}, once each (got ${given.join(", ") || "none"}).`;
}

// A source the source viewer can't open is worth one more try.
function unknownDocumentsProblem(reply: BriefReply, names: readonly string[]): string | null {
  const cited = [
    ...reply.ideas.flatMap((idea) => idea.sources),
    ...reply.glossary.flatMap((term) => term.source ?? []),
  ];
  const unknown = [...new Set(cited.map(({ file }) => file).filter((file) => !names.includes(file)))];
  if (unknown.length === 0) return null;
  return `${unknown.join(", ")} ${unknown.length === 1 ? "isn't a document" : "aren't documents"} of this session; cite only ${names.join(", ")}.`;
}
