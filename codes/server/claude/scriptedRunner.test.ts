import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ClaudeRequest } from "./runner";
import { createScriptedRunner } from "./scriptedRunner";

function briefRequest(overrides: Partial<ClaudeRequest> = {}): ClaudeRequest {
  return {
    step: "brief",
    context: { directions: "Focus on the water cycle.", documents: [{ name: "water-cycle.pdf" }] },
    prompt: "Step: briefing.",
    replySchema: z.object({ summary: z.string() }),
    mode: "grill",
    sessionFolder: "C:\\sessions\\Water",
    model: "claude-opus-5-5",
    language: "en",
    instructions: "# Learn & Grill",
    effort: "high",
    ...overrides,
  } as ClaudeRequest;
}

describe("scripted ClaudeRunner", () => {
  it("returns the script's output and records the request with its step and context", async () => {
    const runner = createScriptedRunner((request) =>
      request.step === "brief" ? { summary: `About ${request.context.documents[0]?.name}` } : null,
    );

    const reply = await runner.run(briefRequest());

    expect(reply.output).toEqual({ summary: "About water-cycle.pdf" });
    expect(runner.requests).toHaveLength(1);
    expect(runner.requests[0]).toMatchObject({
      step: "brief",
      context: { directions: "Focus on the water cycle.", documents: [{ name: "water-cycle.pdf" }] },
      prompt: "Step: briefing.",
    });
  });

  it("starts a new numbered Claude conversation for each call without one, and keeps a resumed one", async () => {
    const runner = createScriptedRunner(() => ({ summary: "s" }));

    const first = await runner.run(briefRequest());
    const second = await runner.run(briefRequest());
    const resumed = await runner.run(briefRequest({ sdkSessionId: "scripted-conversation-1" }));

    expect(first.sdkSessionId).toBe("scripted-conversation-1");
    expect(second.sdkSessionId).toBe("scripted-conversation-2");
    expect(resumed.sdkSessionId).toBe("scripted-conversation-1");
  });

  it("rejects a request whose context doesn't fit its step, before the script sees it", async () => {
    let scriptCalls = 0;
    const runner = createScriptedRunner(() => ++scriptCalls);

    const noDocuments = briefRequest({ context: { directions: "", documents: [] } });

    await expect(runner.run(noDocuments)).rejects.toThrow();
    expect(scriptCalls).toBe(0);
  });

  it("lists the recorded requests for one step", async () => {
    const runner = createScriptedRunner(() => ({ summary: "s" }));
    await runner.run(briefRequest({ prompt: "first" }));
    await runner.run(briefRequest({ prompt: "second" }));

    expect(runner.requestsFor("brief").map((r) => r.prompt)).toEqual(["first", "second"]);
  });

  it("compacts a Claude conversation and keeps its id, recording the request", async () => {
    const runner = createScriptedRunner(() => ({}));

    const reply = await runner.compact({
      mode: "grill",
      sessionFolder: "C:\\sessions\\Water",
      model: "claude-sonnet-5-5",
      language: "en",
      sdkSessionId: "scripted-conversation-4",
      instructions: "# Learn & Grill",
      effort: "high",
    });

    expect(reply).toEqual({ sdkSessionId: "scripted-conversation-4" });
    expect(runner.compactRequests).toMatchObject([{ mode: "grill", sdkSessionId: "scripted-conversation-4" }]);
  });

  it("lists a fixed Model list with an alias row and a model without effort, unless told otherwise", async () => {
    const models = await createScriptedRunner(() => null).listModels();

    expect(models.find(({ value }) => value === "default")).toMatchObject({ resolvedModel: "claude-opus-5-5" });
    expect(models.some(({ supportsEffort }) => !supportsEffort)).toBe(true);
    expect(models.map(({ displayName }) => displayName)).toContain("Fable 5.2");
    const failing = createScriptedRunner(
      () => null,
      () => {},
      () => Promise.reject(new Error("No login.")),
    );
    await expect(failing.listModels()).rejects.toThrow("No login.");
  });
});
