import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { ModelInfo } from "../../shared/schemas";
import { ModelListTimeoutError } from "../claude/runner";
import {
  createTestApp,
  gatedReply,
  readView,
  sendCommand,
  setLanguage,
  setModel,
  updateModels,
  type TestApp,
} from "./testApp";
import { id, quote, send, studiedInEnglish } from "./translationTestSupport";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- settings are checked field by field
async function readSettings(app: TestApp): Promise<any> {
  const response = await app.request("/api/settings");
  expect(response.status).toBe(200);
  return response.json();
}

const savedFile = (app: TestApp): Record<string, unknown> => JSON.parse(readFileSync(app.folders.settingsFile, "utf8"));

// What the Claude login offers in these tests: an alias default row, Sonnet 5.5 (low to high), Fable 5.2 (low and
// max) and a Haiku without effort.
const offered: ModelInfo[] = [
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

describe("Update models", () => {
  it("saves the models the Claude login offers, with when, and remembers them after a restart", async () => {
    harness = await createTestApp();
    harness.setModels(() => offered);
    const before = Date.now();

    const response = await updateModels(harness);

    expect(response.status).toBe(200);
    const answered = await response.json();
    expect(answered.modelList.models).toEqual(offered);
    const updatedAt = Date.parse(answered.modelList.updatedAt);
    expect(updatedAt).toBeGreaterThanOrEqual(before);
    expect(updatedAt).toBeLessThanOrEqual(Date.now());
    expect(answered.notice).toBeUndefined();
    harness.restart();
    expect((await readSettings(harness)).modelList).toEqual(answered.modelList);
  });

  it("chooses the list's default row when no Model was chosen, saving neither the Model nor the Effort", async () => {
    harness = await createTestApp();
    harness.setModels(() => offered);

    const answered = await (await updateModels(harness)).json();

    expect(answered).toMatchObject({ model: "default", effort: "high" });
    expect(answered.notice).toBeUndefined();
    expect(savedFile(harness)).not.toHaveProperty("model");
    expect(savedFile(harness)).not.toHaveProperty("effort");
  });

  it("chooses the first row when no Model was chosen and the list has no default row", async () => {
    harness = await createTestApp();
    harness.setModels(() => offered.slice(1));

    expect(await (await updateModels(harness)).json()).toMatchObject({ model: "claude-sonnet-5-5", effort: "high" });
  });

  it("keeps a saved Model and Effort the login still offers", async () => {
    harness = await createTestApp();
    harness.setModels(() => offered);
    await updateModels(harness);
    await setModel(harness, { model: "claude-fable-5-2", effort: "max" });

    const answered = await (await updateModels(harness)).json();

    expect(answered).toMatchObject({ model: "claude-fable-5-2", effort: "max" });
    expect(answered.notice).toBeUndefined();
  });

  it("switches a saved Model the login no longer offers to the default row, with a notice naming both", async () => {
    harness = await createTestApp();
    harness.setModels(() => offered);
    await updateModels(harness);
    await setModel(harness, { model: "claude-sonnet-5-5", effort: "medium" });
    harness.setModels(() => offered.filter(({ value }) => value !== "claude-sonnet-5-5"));

    const response = await updateModels(harness);

    expect(response.status).toBe(200);
    const answered = await response.json();
    expect(answered).toMatchObject({
      model: "default",
      effort: "medium",
      notice: { from: "Sonnet 5.5", to: "Default (recommended)" },
    });
    expect(savedFile(harness)).toMatchObject({ model: "default", effort: "medium" });
    harness.restart();
    expect(await readSettings(harness)).toMatchObject({ model: "default", effort: "medium" });
    expect((await (await updateModels(harness)).json()).notice).toBeUndefined();
  });

  it("names the old Model as the list before showed it: Opus 5.5 from the built-in list", async () => {
    harness = await createTestApp();
    await setModel(harness, { model: "claude-opus-5-5" });

    const answered = await (await updateModels(harness)).json();

    expect(answered.notice).toEqual({ from: "Opus 5.5", to: "Default (recommended)" });
  });

  it.each([
    ["falls back to high when the Model no longer offers the saved Effort", ["low", "high"], "high"],
    ["falls back to none when the Model offers neither the saved Effort nor high", ["low", "max"], undefined],
    ["has none when the Model no longer supports effort", [], undefined],
  ] as const)("%s, and saves it", async (_, levels, after) => {
    harness = await createTestApp();
    harness.setModels(() => offered);
    await updateModels(harness);
    await setModel(harness, { model: "claude-sonnet-5-5", effort: "medium" });
    harness.setModels(() => [
      { ...offered[1]!, supportsEffort: levels.length > 0, supportedEffortLevels: [...levels] },
    ]);

    const answered = await (await updateModels(harness)).json();

    expect(answered.model).toBe("claude-sonnet-5-5");
    expect(answered.effort).toBe(after);
    expect(answered.notice).toBeUndefined();
    expect(savedFile(harness).effort).toBe(after);
  });

  it.each([
    [
      "listing fails",
      () => Promise.reject(new Error("Claude Code process exited with code 1")),
      "Claude Code process exited with code 1",
    ],
    ["the login offers no models", () => [], "Your Claude login offered no models."],
    [
      "the listing times out",
      () => Promise.reject(new ModelListTimeoutError(60)),
      "Claude didn't list the models within 60 seconds.",
    ],
  ])("answers 502 with why when %s, and changes nothing", async (_, models, error) => {
    harness = await createTestApp();
    harness.setModels(() => offered);
    await updateModels(harness);
    await setModel(harness, { model: "claude-fable-5-2", effort: "max" });
    const before = readFileSync(harness.folders.settingsFile, "utf8");
    const settingsBefore = await readSettings(harness);
    harness.setModels(models);

    const response = await updateModels(harness);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error });
    expect(readFileSync(harness.folders.settingsFile, "utf8")).toBe(before);
    expect(await readSettings(harness)).toEqual(settingsBefore);
  });

  it.each([
    ["the login offers no models", () => [], "你的 Claude 登录没有提供任何模型。"],
    ["the listing times out", () => Promise.reject(new ModelListTimeoutError(60)), "Claude 没有在 60 秒内列出模型。"],
  ])("answers why in Chinese when %s and that is the Language", async (_, models, error) => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");
    harness.setModels(models);

    const response = await updateModels(harness);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error });
  });

  it("waits behind no Session call, and a running call keeps the Model it started with", async () => {
    harness = await createTestApp();
    await setModel(harness, { model: "claude-opus-5-5" });
    await studiedInEnglish(harness);
    const gate = gatedReply({
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
      feedback: "Yes: the sun heats the water into vapour.",
      quote,
    });
    harness.setReply("grade", gate.reply);
    const grading = sendCommand(harness, id, {
      type: "answer",
      questionId: "r1q1",
      answer: "The sun heats sea water.",
    });
    await gate.reached;

    const updated = await updateModels(harness);

    expect(updated.status).toBe(200);
    expect((await updated.json()).model).toBe("default");
    expect((await readView(harness, id)).busy).not.toBeNull();
    gate.release();
    expect((await grading).status).toBe(200);
    await harness.whenIdle(id);
    harness.setReply("grade", (request) => ({
      verdicts: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, verdict: "correct" })),
      feedback: "Yes.",
      quote,
    }));
    await send(harness, { type: "answer", questionId: "r1q2", answer: "Vapour cools into clouds." });

    expect(harness.runner.requestsFor("grade").map(({ model }) => model)).toEqual(["claude-opus-5-5", "default"]);
  });
});
