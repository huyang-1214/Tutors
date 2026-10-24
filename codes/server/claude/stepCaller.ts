// The step caller every Tutor step goes through: run the step, validate the reply against its schema, normalise its
// locations, run the step's checks, and retry once with the rejection appended before giving up.
import type { z } from "zod";
import type { GlossaryTerm } from "../../shared/schemas";
import type { ClaudeRequest, ClaudeRunner, ClaudeStep, RequestBase, StepContext } from "./runner";

export class ClaudeReplyError extends Error {}

// A check returns the problem with a reply, or null when it's fine.
export type ReplyCheck<R> = (reply: R) => string | null;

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
};

export async function callStep<S extends ClaudeStep, R>(
  runner: ClaudeRunner,
  call: StepCall<S, R>,
): Promise<{ reply: R; sdkSessionId: string }> {
  const { fileNames, checkReply, softCheckReply, ...request } = call;
  let prompt = call.prompt;
  let sdkSessionId = call.sdkSessionId;
  for (let attempt = 1; ; attempt++) {
    const result = await runner.run({ ...request, prompt, sdkSessionId } as ClaudeRequest);
    sdkSessionId = result.sdkSessionId;

    const parsed = call.replySchema.safeParse(result.output);
    let problem: string | null;
    if (parsed.success) {
      const reply = normaliseLocations(parsed.data, fileNames);
      problem = checkReply?.(reply) ?? null;
      if (problem === null) {
        const quality = softCheckReply?.(reply) ?? null;
        if (quality === null || attempt === 2) return { reply, sdkSessionId };
        problem = quality;
      }
    } else {
      problem = parsed.error.issues
        .map((issue) => `${issue.path.length === 0 ? "reply" : issue.path.join(".")}: ${issue.message}`)
        .join("; ");
    }

    if (attempt === 2) throw new ClaudeReplyError(`Claude's ${call.step} reply was invalid twice: ${problem}`);
    call.signal?.throwIfAborted();
    // The retry continues the conversation the first attempt started, so the step prompt alone is enough.
    prompt = `${call.prompt}\n\nYour previous reply was rejected: ${problem}\nReply again with valid JSON for this step.`;
  }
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
