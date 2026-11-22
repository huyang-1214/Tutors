// The real ClaudeRunner adapter: the Agent SDK on the learner's Claude Code login, with the options the spike verified.
import { query, type Options, type SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import type { Mode } from "../../shared/schemas";
import { toClaudeJsonSchema } from "../../shared/toClaudeJsonSchema";
import type { ClaudeReply, ClaudeRequest, ClaudeRunner, CompactRequest, RequestBase } from "./runner";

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

async function runQuery(prompt: string, options: Options): Promise<SDKResultMessage> {
  let result: SDKResultMessage | undefined;
  for await (const message of query({ prompt, options })) {
    if (message.type === "result") result = message;
  }
  if (result === undefined) throw new Error("Claude ended without a result");
  return result;
}
