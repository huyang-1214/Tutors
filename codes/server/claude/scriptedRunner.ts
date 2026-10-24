// The scripted ClaudeRunner adapter, for tests and fake-Claude mode: replies come from a script, never from Claude.
import {
  stepContextSchemas,
  type ClaudeReply,
  type ClaudeRequest,
  type ClaudeRunner,
  type ClaudeStep,
  type CompactRequest,
  type StepRequest,
} from "./runner";

// A script may return a promise, so a test can keep Claude "working" until it chooses.
export type ClaudeScript = (request: ClaudeRequest) => unknown;

export type ScriptedRunner = ClaudeRunner & {
  requests: ClaudeRequest[];
  requestsFor<S extends ClaudeStep>(step: S): StepRequest<S>[];
  compactRequests: CompactRequest[];
};

export function createScriptedRunner(script: ClaudeScript): ScriptedRunner {
  const requests: ClaudeRequest[] = [];
  const compactRequests: CompactRequest[] = [];
  let conversationCount = 0;
  return {
    requests,
    requestsFor<S extends ClaudeStep>(step: S) {
      return requests.filter((r): r is StepRequest<S> & ClaudeRequest => r.step === step);
    },
    async run(request): Promise<ClaudeReply> {
      stepContextSchemas[request.step].parse(request.context);
      requests.push(request);
      const sdkSessionId = request.sdkSessionId ?? `scripted-conversation-${++conversationCount}`;
      return { output: await script(request), sdkSessionId };
    },
    compactRequests,
    async compact(request) {
      compactRequests.push(request);
      return { sdkSessionId: request.sdkSessionId };
    },
  };
}
