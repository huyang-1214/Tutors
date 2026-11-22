// The steps both Modes take the same way, each in the Mode's own Claude conversation with its own instructions: the
// Briefing (written by whichever Mode starts first), looking up the Key ideas the learner added, "Say that again,
// simpler" and Compact.
import type { GlossaryTerm, KeyIdea, Language, Mode, Session, SourceLocation } from "../../shared/schemas";
import { instructionsIn } from "./instructions";
import { directionsChangedLine, directionsLine, documentLine, freshContext, ideaLine } from "./promptLines";
import {
  briefReplySchema,
  findSourcesReplySchema,
  simplifyReplySchema,
  type BriefReply,
  type FindSourcesReply,
} from "./replySchemas";
import type { CallSettings, ClaudeRunner, RequestBase } from "./runner";
import { callStep, markedWrittenIn, withModelHint } from "./stepCaller";

export type TutorCall = {
  session: Session;
  sessionFolder: string;
  // Aborts the call when its command is cancelled.
  signal?: AbortSignal;
};

// Every step after the Briefing continues the Mode's Claude conversation; with none (after Start over, or for the
// Mode that didn't write the Briefing), it starts a fresh one, told the Session's Directions, Documents and Key ideas
// first.
// `directionsToldAt` is the Mode progress's: the Directions edit its conversation knows of.
export type ConversationCall = TutorCall & { sdkSessionId?: string; directionsToldAt?: string };

// The Directions-changed line for a call continuing the Mode's conversation when that conversation hasn't been told
// of the learner's last edit; none otherwise. A new conversation starts with the Directions as they stand.
function directionsNews({ session, sdkSessionId, directionsToldAt }: ConversationCall): string | undefined {
  const changedAt = session.directionsChangedAt;
  if (sdkSessionId === undefined || changedAt === undefined || directionsToldAt === changedAt) return undefined;
  return directionsChangedLine(session);
}

export type Briefed = {
  summary: string;
  // The Language the Briefing was written in; its ideas and terms are marked with it.
  writtenIn: Language;
  ideas: KeyIdea[];
  // The Briefing's terms, for the command to merge into the Session glossary.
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
  // The Language the simpler version was written in.
  writtenIn: Language;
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
export type ModeSetup = { mode: Mode; modeInstructions: string; newConversationCommand?: string };

// What every request in a Mode's conversation carries, with the Language, the Model and the Effort read from the
// Settings now, as the call starts. The one place Claude's `instructions` are put together: the Mode's instruction
// file, plus the Language instruction for 中文.
export function conversationRequest(
  { mode, modeInstructions }: ModeSetup,
  settings: CallSettings,
  { sessionFolder, sdkSessionId, signal }: ConversationCall,
): RequestBase & { mode: Mode } {
  const language = settings.language();
  return {
    mode,
    sessionFolder,
    model: settings.model(),
    effort: settings.effort(),
    language,
    sdkSessionId,
    instructions: instructionsIn(language, modeInstructions),
    signal,
  };
}

// What every step after the Briefing sends besides its own prompt, context and checks: the request, the Session's
// Document names, what a fresh conversation is told first, and the Directions-changed line (`directionsNews`). A
// Mode's command for a new conversation isn't here, as a step whose prompt starts with a skill command can't take it.
export function conversationStep(
  setup: ModeSetup,
  settings: CallSettings,
  call: ConversationCall,
): RequestBase & { mode: Mode; fileNames: string[]; freshContext: string; directionsChanged: string | undefined } {
  return {
    ...conversationRequest(setup, settings, call),
    fileNames: call.session.files.map(({ name }) => name),
    freshContext: freshContext(call.session),
    directionsChanged: directionsNews(call),
  };
}

// The most Documents the Briefing's 5 to 12 Key ideas could each have one of. With more (a crawled site's pages, say),
// the Briefing asks for ideas that span them.
const maxDocumentsForIdeaEach = 12;

// The Settings are read as each call is made, so a change applies to the next call and never a running one.
export function createModeSteps(runner: ClaudeRunner, setup: ModeSetup, settings: CallSettings): ModeSteps {
  const { newConversationCommand } = setup;
  const request = (call: ConversationCall) => conversationRequest(setup, settings, call);
  return {
    // The Briefing starts the Mode's Claude conversation.
    async brief(call) {
      const { session } = call;
      const fileNames = session.files.map(({ name }) => name);
      const { reply, sdkSessionId, writtenIn } = await callStep(runner, {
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
          ...(session.files.length > maxDocumentsForIdeaEach
            ? [
                "- With this many documents, choose key ideas that span the documents rather than one idea per document.",
              ]
            : []),
          "- glossary: the documents' key terms, each with a plain-words definition and its location.",
        ].join("\n"),
        replySchema: briefReplySchema,
        fileNames,
        softCheckReply: (reply) => unknownDocumentsProblem(reply, fileNames),
        ...request(call),
        newConversationCommand,
      });
      return {
        summary: reply.summary,
        writtenIn,
        ideas: markedWrittenIn(
          reply.ideas.map((idea, index) => ({ id: `i${index + 1}`, ...idea })),
          writtenIn,
        ),
        glossary: markedWrittenIn(reply.glossary, writtenIn),
        sdkSessionId,
      };
    },

    async findSources({ ideas, ...call }) {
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
        checkReply: (reply) => askedIdeasProblem(reply, ideaIds),
        ...conversationStep(setup, settings, call),
        newConversationCommand,
      });
      return { sources: reply.ideas, sdkSessionId: conversation };
    },

    // wait-what runs only when the prompt starts with its command, so nothing may come before it: not even the
    // Mode's own command for a new conversation.
    async simplify({ text, ...call }) {
      const {
        reply,
        sdkSessionId: conversation,
        writtenIn,
      } = await callStep(runner, {
        step: "simplify",
        context: { text },
        prompt: `/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n${text}`,
        replySchema: simplifyReplySchema,
        ...conversationStep(setup, settings, call),
      });
      return { simpler: reply.simpler, writtenIn, sdkSessionId: conversation };
    },

    // Not a step: no prompt of its own, no reply schema and no retry.
    async compact(call) {
      const compactRequest = { ...request(call), sdkSessionId: call.sdkSessionId };
      return withModelHint(compactRequest, () => runner.compact(compactRequest));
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
