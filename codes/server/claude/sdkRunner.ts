// The real ClaudeRunner adapter: the Agent SDK on the learner's Claude Code login, with the options the spike verified.
// Listing the models opens a query whose streaming prompt never sends a message and reads `supportedModels()`.
import { tmpdir } from "node:os";
import {
  query,
  type ModelInfo as SdkModelInfo,
  type Options,
  type SDKAssistantMessage,
  type SDKResultMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { effortSchema, type Effort, type Mode, type ModelInfo } from "../../shared/schemas";
import { toClaudeJsonSchema } from "../../shared/toClaudeJsonSchema";
import {
  ModelListTimeoutError,
  ModelUnavailableError,
  type ClaudeReply,
  type ClaudeRequest,
  type ClaudeRunner,
  type CompactRequest,
  type RequestBase,
} from "./runner";

// Bare names: plugin copies such as `mattpocock-skills:grilling` also exist.
const skillsByMode: Record<Mode, string[]> = {
  grill: ["grilling", "domain-modeling", "wait-what"],
  learn: ["domain-modeling", "wait-what"],
};

export function createSdkRunner(): ClaudeRunner {
  return {
    async run(request: ClaudeRequest): Promise<ClaudeReply> {
      const result = await runQuery(request.prompt, {
        ...baseOptions(request),
        outputFormat: { type: "json_schema", schema: toClaudeJsonSchema(request.replySchema) },
      });
      if (result.subtype !== "success" || result.structured_output === undefined) {
        throw new Error(`Claude didn't return a structured reply for ${request.step} (${result.subtype})`);
      }
      return { output: result.structured_output, sdkSessionId: result.session_id };
    },
    async compact(request: CompactRequest): Promise<{ sdkSessionId: string }> {
      const result = await runQuery("/compact", baseOptions(request));
      if (result.subtype !== "success") throw new Error(`Claude couldn't compact the conversation (${result.subtype})`);
      return { sdkSessionId: result.session_id };
    },
    async listModels(): Promise<ModelInfo[]> {
      // A streaming prompt that ends, never having sent a message, once the models are read: no turn is spent.
      let finish = (): void => {};
      const finished = new Promise<void>((resolve) => (finish = resolve));
      const noMessages: AsyncIterable<SDKUserMessage> = {
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            await finished;
            return { done: true, value: undefined };
          },
        }),
      };
      const listing = query({
        prompt: noMessages,
        options: {
          cwd: tmpdir(),
          // The user settings stay, as they can narrow the list (`availableModels`) as Claude Code does.
          settingSources: ["user"],
          // No transcript is written, and none of the learner's hooks run (managed ones still do).
          persistSession: false,
          settings: { disableAllHooks: true },
          tools: [],
          allowedTools: [],
          permissionMode: "dontAsk",
          strictMcpConfig: true,
        },
      });
      let timer: NodeJS.Timeout | undefined;
      const timedOut = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ModelListTimeoutError(listModelsTimeoutMs / 1000)), listModelsTimeoutMs);
      });
      try {
        return (await Promise.race([listing.supportedModels(), timedOut])).map(modelInfoOf);
      } finally {
        clearTimeout(timer);
        finish();
        listing.close();
      }
    },
  };
}

const listModelsTimeoutMs = 60_000;

// The SDK's row as the Model list keeps it: a missing `supportsEffort` or `supportedEffortLevels` is none, and a level
// this app doesn't know is left out.
function modelInfoOf({ value, displayName, description, resolvedModel, ...row }: SdkModelInfo): ModelInfo {
  const levels = (row.supportedEffortLevels ?? []).filter(
    (level): level is Effort => effortSchema.safeParse(level).success,
  );
  return {
    value,
    displayName: displayName === "" ? value : displayName,
    description,
    ...(resolvedModel === undefined ? {} : { resolvedModel }),
    supportsEffort: row.supportsEffort ?? false,
    supportedEffortLevels: levels,
  };
}

function baseOptions(request: RequestBase): Options {
  // A one-off call (translation) has everything it needs in its prompt, and leaves no conversation behind.
  const oneOff = request.mode === null;
  return {
    cwd: request.sessionFolder,
    model: request.model,
    // No Effort means the SDK's own default for the Model.
    ...(request.effort === undefined ? {} : { effort: request.effort }),
    ...(request.sdkSessionId === undefined ? {} : { resume: request.sdkSessionId }),
    ...(oneOff ? { persistSession: false } : {}),
    settingSources: ["user"],
    skills: request.mode === null ? [] : skillsByMode[request.mode],
    tools: oneOff ? [] : ["Read"],
    allowedTools: oneOff ? [] : ["Read"],
    permissionMode: "dontAsk",
    // Without this, the learner's MCP tools are still offered to Claude despite `tools` (spike finding 1).
    strictMcpConfig: true,
    systemPrompt: { type: "preset", preset: "claude_code", append: request.instructions },
    abortController: abortControllerFor(request.signal),
  };
}

function abortControllerFor(signal: AbortSignal | undefined): AbortController {
  const controller = new AbortController();
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  return controller;
}

// A call the SDK marks `model_not_found` (the Model is retired, unknown or not on the login) fails with its own words
// for it, if any, as a ModelUnavailableError, whatever the result says after.
async function runQuery(prompt: string, options: Options): Promise<SDKResultMessage> {
  let result: SDKResultMessage | undefined;
  let modelNotFound: string | undefined;
  for await (const message of query({ prompt, options })) {
    if (message.type === "result") result = message;
    if (message.type === "assistant" && message.error === "model_not_found") modelNotFound = textOf(message);
  }
  if (modelNotFound !== undefined && (result === undefined || result.is_error)) {
    throw new ModelUnavailableError(options.model ?? "", modelNotFound === "" ? undefined : modelNotFound);
  }
  if (result === undefined) throw new Error("Claude ended without a result");
  return result;
}

function textOf(message: SDKAssistantMessage): string {
  return message.message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join(" ")
    .trim();
}
