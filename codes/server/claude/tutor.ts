// The Grill Tutor: one method per step. It hides the prompts (guide §3.6), the Grill instruction file, the reply
// schemas and checks, and everything the step caller does.
import type { GlossaryTerm, KeyIdea, Session } from "../../shared/schemas";
import { grillInstructions } from "./instructions";
import { briefReplySchema, type BriefReply } from "./replySchemas";
import type { ClaudeRunner } from "./runner";
import { callStep, mergeGlossary } from "./stepCaller";

export type TutorCall = {
  session: Session;
  sessionFolder: string;
};

export type Briefed = {
  summary: string;
  ideas: KeyIdea[];
  // The Session glossary with the Briefing's terms merged in.
  glossary: GlossaryTerm[];
  sdkSessionId: string;
};

export type GrillTutor = {
  brief(call: TutorCall): Promise<Briefed>;
};

export function createGrillTutor(runner: ClaudeRunner): GrillTutor {
  return {
    // The Briefing starts Grill's Claude conversation.
    async brief({ session, sessionFolder }) {
      const fileNames = session.files.map(({ name }) => name);
      const { reply, sdkSessionId } = await callStep(runner, {
        step: "brief",
        context: { directions: session.directions, documents: fileNames.map((name) => ({ name })) },
        prompt: [
          "Step: briefing.",
          directionsLine(session),
          "Documents:",
          ...session.files.map((document) => `- ${document.name}: ${document.path}`),
          "Read every document, then return:",
          "- summary: 3 to 6 sentences on what the documents are about and why they matter, for a newcomer, shaped by the directions.",
          "- ideas: 5 to 12 key ideas the learner must understand, most important first for the directions. Each has a title, a one-sentence description and at least one source location.",
          "- glossary: the documents' key terms, each with a plain-words definition and its location.",
        ].join("\n"),
        replySchema: briefReplySchema,
        fileNames,
        softCheckReply: (reply) => unknownDocumentsProblem(reply, fileNames),
        mode: "grill",
        sessionFolder,
        model: session.model,
        instructions: grillInstructions,
      });
      return {
        summary: reply.summary,
        ideas: reply.ideas.map((idea, index) => ({ id: `i${index + 1}`, ...idea })),
        glossary: mergeGlossary(session.glossary, reply.glossary),
        sdkSessionId,
      };
    },
  };
}

function directionsLine(session: Session): string {
  const directions = session.directions.trim();
  return `Directions from the learner: ${directions === "" ? "(none given: cover the documents' main ideas)" : directions}`;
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
