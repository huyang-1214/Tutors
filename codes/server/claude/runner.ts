// The ClaudeRunner seam: one step request in, the structured output and the Claude conversation id out.
// sdkRunner is the real adapter; scriptedRunner serves tests and fake-Claude mode.
import { z } from "zod";
import { maxHints } from "../../shared/grillLimits";
import {
  ideaStatusSchema,
  languageSchema,
  levelSchema,
  modeSchema,
  roundKindSchema,
  sourceLocationSchema,
  type Language,
  type Mode,
  type Model,
} from "../../shared/schemas";

// Each step's typed context, so scripted replies never parse prompts. Later steps add their entry here.
export const stepContextSchemas = {
  brief: z.object({
    directions: z.string(),
    documents: z.array(z.object({ name: z.string().min(1) })).min(1),
  }),
  findSources: z.object({
    ideas: z.array(z.object({ id: z.string(), title: z.string(), description: z.string() })).min(1),
  }),
  buildRound: z.object({
    round: z.number().int().positive(),
    kind: roundKindSchema,
    slots: z
      .array(
        z.object({
          number: z.number().int().positive(),
          level: levelSchema,
          ideas: z.array(z.object({ id: z.string(), title: z.string() })).min(1),
        }),
      )
      .min(1)
      .max(5),
  }),
  grade: z.object({
    questionId: z.string(),
    question: z.string(),
    level: levelSchema,
    ideas: z.array(z.object({ id: z.string(), title: z.string(), sources: z.array(sourceLocationSchema) })).min(1),
    hints: z.array(z.string()),
    answer: z.string(),
  }),
  hint: z.object({
    questionId: z.string(),
    question: z.string(),
    // The Hint to write, from 1 to the cap; `hints` holds the ones before it.
    hintNumber: z.number().int().min(1).max(maxHints),
    hints: z.array(z.string()),
  }),
  explain: z.object({
    questionId: z.string(),
    question: z.string(),
    ideas: z.array(z.object({ id: z.string(), title: z.string(), sources: z.array(sourceLocationSchema) })).min(1),
  }),
  sideQuestion: z.object({
    question: z.string().min(1),
    // The Questions the learner still has to answer, which the reply must not give away.
    openQuestions: z.array(z.object({ questionId: z.string(), question: z.string() })),
  }),
  simplify: z.object({
    // The text to say again in simpler words.
    text: z.string().min(1),
  }),
  summarize: z.object({
    // True when Grill has finished; false for the Summary so far.
    finished: z.boolean(),
    ideas: z.array(z.object({ id: z.string(), title: z.string(), status: ideaStatusSchema })).min(1),
  }),
  lesson: z.object({
    // The Lesson's number once saved, and the Key idea it teaches.
    lessonNumber: z.number().int().positive(),
    idea: z.object({ id: z.string(), title: z.string(), sources: z.array(sourceLocationSchema) }),
    // The ideas with a Lesson written so far, which this one may build on.
    lessonsDone: z.array(z.object({ ideaId: z.string(), title: z.string() })),
    // Set when the Lesson is rewritten with a Side question's answer worked in ("Add to this lesson").
    addingAnswerTo: z.string().optional(),
  }),
  reviewLesson: z.object({
    lessonNumber: z.number().int().positive(),
    // This Review lesson's place among the planned ones, and how many there are.
    reviewNumber: z.number().int().positive(),
    reviewCount: z.number().int().positive(),
    // The group of ideas it connects.
    ideas: z.array(z.object({ id: z.string(), title: z.string() })).min(2),
    // Set when the Review lesson is rewritten with a Side question's answer worked in ("Add to this lesson").
    addingAnswerTo: z.string().optional(),
  }),
  translate: z.object({
    piece: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("briefing") }),
      z.object({ kind: z.literal("lesson"), lessonNumber: z.number().int().positive() }),
      z.object({ kind: z.literal("round"), roundNumber: z.number().int().positive() }),
      z.object({ kind: z.literal("sideQuestions"), mode: modeSchema }),
      z.object({ kind: z.literal("summary") }),
    ]),
    // The Language translated into, and the piece's text as sent, whose shape the reply keeps.
    target: languageSchema,
    text: z.record(z.string(), z.unknown()),
  }),
};

export type ClaudeStep = keyof typeof stepContextSchemas;
export type StepContext<S extends ClaudeStep> = z.infer<(typeof stepContextSchemas)[S]>;

export type RequestBase = {
  // The Mode whose Claude conversation the call is in; null for a one-off call outside both (the translate step),
  // which resumes nothing, keeps no conversation and has no skills or tools.
  mode: Mode | null;
  // The Session folder: Claude's working directory, which also keys its conversation transcripts.
  sessionFolder: string;
  model: Model;
  // The Language Claude writes in, read when the call was made.
  language: Language;
  // The Mode's Claude conversation to resume; absent for its first call.
  sdkSessionId?: string;
  // The Mode's instruction file, plus the Language instruction for 中文: appended to the system prompt.
  instructions: string;
  // How hard Claude thinks. Always set, so the learner's own Claude Code effort setting never applies.
  effort: EffortLevel;
  signal?: AbortSignal;
};

export type EffortLevel = "low" | "medium" | "high" | "xhigh" | "max";

export type StepRequest<S extends ClaudeStep> = RequestBase & {
  step: S;
  context: StepContext<S>;
  prompt: string;
  replySchema: z.ZodType;
};

export type ClaudeRequest = { [S in ClaudeStep]: StepRequest<S> }[ClaudeStep];

export type ClaudeReply = { output: unknown; sdkSessionId: string };

export type CompactRequest = RequestBase & { mode: Mode; sdkSessionId: string };

export interface ClaudeRunner {
  run(request: ClaudeRequest): Promise<ClaudeReply>;
  // Runs /compact on the Mode's conversation and returns the conversation id to store.
  compact(request: CompactRequest): Promise<{ sdkSessionId: string }>;
}
