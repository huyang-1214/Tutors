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

// What /compact does in a script: the conversation id it comes back with, or nothing to keep the same one. It may
// throw, as Claude can fail to compact.
export type CompactScript = (request: CompactRequest) => Promise<string | void> | string | void;

export type ScriptedRunner = ClaudeRunner & {
  requests: ClaudeRequest[];
  requestsFor<S extends ClaudeStep>(step: S): StepRequest<S>[];
  compactRequests: CompactRequest[];
};

export function createScriptedRunner(script: ClaudeScript, compactScript: CompactScript = () => {}): ScriptedRunner {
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
