// The step caller every Tutor step goes through: run the step, validate the reply against its schema, normalise its
// locations, run the step's checks, and retry once with the rejection appended before giving up.
import type { z } from "zod";
import type { GlossaryTerm, Language } from "../../shared/schemas";
import { stringsFor } from "../../shared/strings";
import {
  ModelUnavailableError,
  type ClaudeRequest,
  type ClaudeRunner,
  type ClaudeStep,
  type RequestBase,
  type StepContext,
} from "./runner";

export class ClaudeReplyError extends Error {}

// A check returns the problem with a reply, or null when it's fine.
export type ReplyCheck<R> = (reply: R) => string | null;

// The request fields come from `conversationRequest` (modeSteps.ts), which puts the instructions together.
export type StepCall<S extends ClaudeStep, R> = RequestBase & {
  step: S;
  context: StepContext<S>;
  prompt: string;
  replySchema: z.ZodType<R>;
  // The Session's own Document names, which every location's `file` is mapped back to.
  fileNames: readonly string[];
  // Hard: a reply failing it is rejected.
  checkReply?: ReplyCheck<R>;
  // Quality: a reply failing it earns one retry, then is accepted.
  softCheckReply?: ReplyCheck<R>;
  // What Claude must know of the Session when the Mode has no conversation (after Start over, say): sent with the
  // first prompt of the new one.
  freshContext?: string;
  // The Directions-changed line (`directionsNews`), sent with the first prompt of a call continuing the conversation.
  directionsChanged?: string;
  // Starts the first prompt of a new conversation: Learn's `/teach `, which loads the teach skill for the whole
  // conversation. Never sent again, so the retry, which resumes, doesn't carry it.
  newConversationCommand?: string;
};

// `writtenIn` is the Language Claude was asked to write the reply in.
export async function callStep<S extends ClaudeStep, R>(
  runner: ClaudeRunner,
  call: StepCall<S, R>,
): Promise<{ reply: R; sdkSessionId: string; writtenIn: Language }> {
  // The retry sends the same request, so it keeps the Language, the Model and the Effort the call started with.
  const { fileNames, checkReply, softCheckReply, freshContext, directionsChanged, newConversationCommand, ...request } =
    call;
  let prompt = call.prompt;
  if (call.sdkSessionId === undefined) {
    prompt = `${newConversationCommand ?? ""}${prompt}`;
    if (freshContext !== undefined) prompt = withLeadingContext(prompt, freshContext);
  } else if (directionsChanged !== undefined) {
    prompt = withLeadingContext(prompt, directionsChanged);
  }
  let sdkSessionId = call.sdkSessionId;
  for (let attempt = 1; ; attempt++) {
    const result = await withModelHint(call, () => runner.run({ ...request, prompt, sdkSessionId } as ClaudeRequest));
    // A cancelled call's reply is never used, nor retried.
    call.signal?.throwIfAborted();
    // A one-off call (no Mode) keeps no conversation, so its retry starts afresh too.
    if (call.mode !== null) sdkSessionId = result.sdkSessionId;

    const parsed = call.replySchema.safeParse(result.output);
    let problem: string | null;
    if (parsed.success) {
      const reply = normaliseLocations(parsed.data, fileNames);
      problem = checkReply?.(reply) ?? null;
      if (problem === null) {
        const quality = softCheckReply?.(reply) ?? null;
        if (quality === null || attempt === 2) {
          return { reply, sdkSessionId: result.sdkSessionId, writtenIn: call.language };
        }
        problem = quality;
      }
    } else {
      problem = parsed.error.issues
        .map((issue) => `${issue.path.length === 0 ? "reply" : issue.path.join(".")}: ${issue.message}`)
        .join("; ");
    }

    if (attempt === 2) throw new ClaudeReplyError(`Claude's ${call.step} reply was invalid twice: ${problem}`);
    // The retry continues the conversation the first attempt started, so the step prompt alone is enough; a one-off
    // step's prompt carries everything anyway.
    prompt = `${call.prompt}\n\nYour previous reply was rejected: ${problem}\nReply again with valid JSON for this step.`;
  }
}

// The Agent SDK's words when the API doesn't know the Model or the login can't use it (Claude Code 2.1.307's
// `model_not_found` errors): "There's an issue with the selected model (…). It may not exist or you may not have
// access to it.", and, when it has a newer model of the family to suggest, "The model … is not available on your …
// deployment."
const modelUnavailableWords = [
  /there's an issue with the selected model \(.*\)\. it may not exist or you may not have access to it/i,
  /the model \S+ is not available on your \S+ deployment/i,
];

// True when the SDK says the call's Model is unavailable or unknown: the runner said so, or the error is in its words.
export function isModelUnavailable(error: unknown): boolean {
  if (error instanceof ModelUnavailableError) return true;
  return error instanceof Error && modelUnavailableWords.some((words) => words.test(error.message));
}

// Runs a Claude call, and when it fails on a Model the SDK says is unavailable or unknown, the learner's error ends by
// pointing to Settings, in the Language the call was made in; when the SDK gave no words for it, the error names the
// Model in that Language. Nothing else changes: no Setting is switched, and any other failure is thrown as it was.
export async function withModelHint<T>(request: Pick<RequestBase, "language">, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!isModelUnavailable(error)) throw error;
    const strings = stringsFor(request.language).server;
    const reason =
      error instanceof ModelUnavailableError && error.sdkWords === undefined
        ? strings.modelNotAvailable(error.model)
        : (error as Error).message;
    throw new Error(strings.modelUnavailable(reason), { cause: error });
  }
}

// The context goes before the prompt, except after one starting with a skill command (/wait-what, /teach), which
// must stay first for the skill to run.
function withLeadingContext(prompt: string, context: string): string {
  return prompt.startsWith("/") ? `${prompt}\n\n${context}` : `${context}\n${prompt}`;
}

// Claude cites `docs/extracted/deck.pptx.md`, `docs/SPEC.pdf`…: every `file` field in a reply is mapped back to the
// Session's own name for it, by base name (case-insensitively), else with a trailing `.md` or `.pdf` stripped.
export function normaliseLocations<T>(value: T, fileNames: readonly string[]): T {
  if (Array.isArray(value)) return value.map((item: unknown) => normaliseLocations(item, fileNames)) as T;
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).map(([key, field]) => [
    key,
    key === "file" && typeof field === "string" ? documentName(field, fileNames) : normaliseLocations(field, fileNames),
  ]);
  return Object.fromEntries(entries) as T;
}

function documentName(file: string, fileNames: readonly string[]): string {
  const base = file.split(/[\\/]/).pop() ?? file;
  const find = (name: string) => fileNames.find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  return find(base) ?? find(base.replace(/\.(md|pdf)$/i, "")) ?? base;
}

// Each record Claude wrote, marked with the Language it was written in.
export function markedWrittenIn<T extends object>(
  records: readonly T[],
  language: Language,
): (T & { writtenIn: Language })[] {
  return records.map((record) => ({ ...record, writtenIn: language }));
}

// New terms join the Session glossary unless the term is already there, compared case-insensitively.
export function mergeGlossary(glossary: readonly GlossaryTerm[], added: readonly GlossaryTerm[]): GlossaryTerm[] {
  const merged = [...glossary];
  const known = new Set(glossary.map(({ term }) => term.trim().toLowerCase()));
  for (const term of added) {
    const key = term.term.trim().toLowerCase();
    if (known.has(key)) continue;
    known.add(key);
    merged.push(term);
  }
  return merged;
}
