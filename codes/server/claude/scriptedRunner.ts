// The scripted ClaudeRunner adapter, for tests and fake-Claude mode: replies come from a script, never from Claude.
import type { ModelInfo } from "../../shared/schemas";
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

// What /compact does in a script: the conversation id it comes back with, or nothing to keep the same one. It may
// throw, as Claude can fail to compact.
export type CompactScript = (request: CompactRequest) => Promise<string | void> | string | void;

// What listing the models does in a script: the rows the "login" offers. It may throw, as listing can fail.
export type ModelsScript = () => Promise<ModelInfo[]> | ModelInfo[];

// The Model list the scripted runner offers unless told otherwise: an alias default row pointing at Opus 5.5 with every
// Effort, Sonnet 5.5 (low to high), Fable 5.2 (low and max) and Haiku 5 without effort.
export const fakeModelList: ModelInfo[] = [
  {
    value: "default",
    displayName: "Default (recommended)",
    description: "Opus 5.5 for most work",
    resolvedModel: "claude-opus-5-5",
    supportsEffort: true,
    supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"],
  },
  {
    value: "claude-sonnet-5-5",
    displayName: "Sonnet 5.5",
    description: "Fast and capable",
    supportsEffort: true,
    supportedEffortLevels: ["low", "medium", "high"],
  },
  {
    value: "claude-fable-5-2",
    displayName: "Fable 5.2",
    description: "Stories",
    supportsEffort: true,
    supportedEffortLevels: ["low", "max"],
  },
  {
    value: "claude-haiku-5",
    displayName: "Haiku 5",
    description: "Quickest",
    supportsEffort: false,
    supportedEffortLevels: [],
  },
];

export type ScriptedRunner = ClaudeRunner & {
  requests: ClaudeRequest[];
  requestsFor<S extends ClaudeStep>(step: S): StepRequest<S>[];
  compactRequests: CompactRequest[];
};

export function createScriptedRunner(
  script: ClaudeScript,
  compactScript: CompactScript = () => {},
  modelsScript: ModelsScript = () => fakeModelList,
): ScriptedRunner {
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
      const output = await unlessAborted(
        Promise.resolve().then(() => script(request)),
        request.signal,
      );
      return { output, sdkSessionId };
    },
    compactRequests,
    async compact(request) {
      compactRequests.push(request);
      const compacted = await unlessAborted(
        Promise.resolve().then(() => compactScript(request)),
        request.signal,
      );
      return { sdkSessionId: compacted ?? request.sdkSessionId };
    },
    async listModels() {
      return structuredClone(await modelsScript());
    },
  };
}

// As the SDK does, a cancelled call fails at once with the signal's reason, even while the script is still "working".
function unlessAborted<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return work;
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
