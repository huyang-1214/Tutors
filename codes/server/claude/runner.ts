// The ClaudeRunner seam: one step request in, the structured output and the Claude conversation id out.
// sdkRunner is the real adapter; scriptedRunner serves tests and fake-Claude mode.
import { z } from "zod";
import type { Mode, Model } from "../../shared/schemas";

// Each step's typed context, so scripted replies never parse prompts. Later steps add their entry here.
export const stepContextSchemas = {
  brief: z.object({
    directions: z.string(),
    documents: z.array(z.object({ name: z.string().min(1) })).min(1),
  }),
};

export type ClaudeStep = keyof typeof stepContextSchemas;
export type StepContext<S extends ClaudeStep> = z.infer<(typeof stepContextSchemas)[S]>;

export type RequestBase = {
  mode: Mode;
  // The Session folder: Claude's working directory, which also keys its conversation transcripts.
  sessionFolder: string;
  model: Model;
  // The Mode's Claude conversation to resume; absent for its first call.
  sdkSessionId?: string;
  // The Mode's instruction file, appended to the system prompt.
  instructions: string;
  signal?: AbortSignal;
};

export type StepRequest<S extends ClaudeStep> = RequestBase & {
  step: S;
  context: StepContext<S>;
  prompt: string;
  replySchema: z.ZodType;
};

export type ClaudeRequest = { [S in ClaudeStep]: StepRequest<S> }[ClaudeStep];

export type ClaudeReply = { output: unknown; sdkSessionId: string };

export type CompactRequest = RequestBase & { sdkSessionId: string };

export interface ClaudeRunner {
  run(request: ClaudeRequest): Promise<ClaudeReply>;
  // Runs /compact on the Mode's conversation and returns the conversation id to store.
  compact(request: CompactRequest): Promise<{ sdkSessionId: string }>;
}
