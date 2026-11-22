import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createTestApp,
  gatedReply,
  postSession,
  readView,
  saveModelList,
  sendCommand,
  setLanguage,
  setModel,
  testModelList,
  type TestApp,
} from "./testApp";
import { id, quote, send, studiedInEnglish, water } from "./translationTestSupport";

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

const builtInList = {
  updatedAt: null,
  models: [
    {
      value: "claude-opus-5-5",
      displayName: "Opus 5.5",
      description: "Claude Opus 5.5",
      supportsEffort: true,
      supportedEffortLevels: ["high"],
    },
  ],
};

describe("the Model and Effort Settings", () => {
  it("are Opus 5.5 at high from the built-in Model list when nothing is saved", async () => {
    harness = await createTestApp();

    const settings = await readSettings(harness);

    expect(settings).toMatchObject({ model: "claude-opus-5-5", effort: "high", modelList: builtInList });
  });

  it.each([
    ["a Model list with no rows", { modelList: { updatedAt: "2026-11-20T09:30:00.000Z", models: [] } }],
    ["a Model list never updated", { modelList: { updatedAt: null, models: testModelList } }],
    [
      "a Model row missing its Efforts",
      { modelList: { updatedAt: "2026-11-20T09:30:00.000Z", models: [{ value: "x" }] } },
    ],
    ["a Model that isn't text", { model: 5 }],
    ["an Effort it doesn't know", { effort: "extreme" }],
  ])("are Opus 5.5 at high at launch when the settings file holds %s, keeping every other key", async (_, bad) => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ quizLength: 6, theme: "dark", ...bad }));
    harness.restart();

    expect(await readSettings(harness)).toMatchObject({
      quizLength: 6,
      model: "claude-opus-5-5",
      effort: "high",
      modelList: builtInList,
    });
    await setModel(harness, { effort: "high" });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toEqual({
      quizLength: 6,
      theme: "dark",
      effort: "high",
    });
  });

  it("uses the saved Effort and Model as they resolve against the saved list, which keeps the other choices", async () => {
    harness = await createTestApp();
    writeFileSync(harness.folders.settingsFile, JSON.stringify({ model: "claude-fable-5-1", effort: "xhigh" }));
    saveModelList(harness);

    expect(await readSettings(harness)).toMatchObject({ model: "default", effort: "xhigh" });
  });
});

describe("choosing the Model and Effort", () => {
  it("starts on the list's default row at high when no Model was chosen", async () => {
    harness = await createTestApp();
    saveModelList(harness);

    expect(await readSettings(harness)).toMatchObject({
      model: "default",
      effort: "high",
      modelList: { updatedAt: "2026-11-20T09:30:00.000Z", models: testModelList },
    });
  });

  it("saves a Model and an Effort it supports, and answers every Setting", async () => {
    harness = await createTestApp();
    saveModelList(harness);

    const response = await setModel(harness, { model: "claude-sonnet-5-5", effort: "low" });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ language: "en", model: "claude-sonnet-5-5", effort: "low" });
    expect(JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"))).toMatchObject({
      model: "claude-sonnet-5-5",
      effort: "low",
    });
  });

  it("saves an Effort on its own, for the Model chosen", async () => {
    harness = await createTestApp();
    saveModelList(harness);

    const response = await setModel(harness, { effort: "max" });

    expect(response.status).toBe(200);
    expect(await readSettings(harness)).toMatchObject({ model: "default", effort: "max" });
  });

  it.each([
    ["keeps the Effort the new Model supports", "medium", "claude-sonnet-5-5", "medium"],
    ["falls back to high when the new Model lacks the Effort", "xhigh", "claude-sonnet-5-5", "high"],
    [
      "falls back to none when the new Model offers neither the Effort nor high",
      "medium",
      "claude-fable-5-2",
      undefined,
    ],
    ["has no Effort on a Model without effort", "high", "claude-haiku-5", undefined],
  ])("on a Model change on its own, %s, and saves it", async (_, before, model, after) => {
    harness = await createTestApp();
    saveModelList(harness);
    await setModel(harness, { effort: before as "medium" });

    const response = await setModel(harness, { model });

    expect(response.status).toBe(200);
    const settings = await response.json();
    expect(settings.model).toBe(model);
    expect(settings.effort).toBe(after);
    const file = JSON.parse(readFileSync(harness.folders.settingsFile, "utf8"));
    expect(file.model).toBe(model);
    expect(file.effort).toBe(after);
  });

  it("remembers both after a restart", async () => {
    harness = await createTestApp();
    saveModelList(harness);
    await setModel(harness, { model: "claude-fable-5-2", effort: "max" });

    harness.restart();

    expect(await readSettings(harness)).toMatchObject({ model: "claude-fable-5-2", effort: "max" });
  });

  it.each([
    ["a Model not in the list", { model: "claude-fable-5-1" }],
    ["an Effort the chosen Model doesn't support", { effort: "medium" }],
    ["an Effort the new Model doesn't support", { model: "claude-sonnet-5-5", effort: "max" }],
    ["an Effort for a Model without effort", { model: "claude-haiku-5", effort: "high" }],
    ["an Effort it doesn't know", { effort: "extreme" }],
    ["an empty Model", { model: "" }],
  ])("refuses %s with 400 and changes nothing", async (_, change) => {
    harness = await createTestApp();
    saveModelList(harness, testModelList.slice(1));
    await setModel(harness, { model: "claude-fable-5-2", effort: "max" });
    const before = readFileSync(harness.folders.settingsFile, "utf8");

    const response = await setModel(harness, change as { model: string });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
    expect(await readSettings(harness)).toMatchObject({ model: "claude-fable-5-2", effort: "max" });
    expect(readFileSync(harness.folders.settingsFile, "utf8")).toBe(before);
  });

  it("refuses the whole change, the Language too, when the Model is refused", async () => {
    harness = await createTestApp();

    const response = await harness.request("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ language: "zh", quizLength: 6, model: "claude-sonnet-5-5" }),
    });

    expect(response.status).toBe(400);
    expect(await readSettings(harness)).toMatchObject({ language: "en", quizLength: 4, model: "claude-opus-5-5" });
  });

  it("offers only Opus 5.5 at high on the built-in list", async () => {
    harness = await createTestApp();

    expect((await setModel(harness, { model: "claude-opus-5-5", effort: "high" })).status).toBe(200);
    expect((await setModel(harness, { effort: "max" })).status).toBe(400);
  });
});

// The Model and Effort each Claude call since `from` (its index among the requests) ran with, by step, and each
// Compact's.
function callsSince(app: TestApp, from: { steps: number; compacts: number }) {
  return {
    steps: app.runner.requests.slice(from.steps).map(({ step, model, effort }) => ({ step, model, effort })),
    compacts: app.runner.compactRequests.slice(from.compacts).map(({ model, effort }) => ({ model, effort })),
  };
}

const mark = (app: TestApp) => ({ steps: app.runner.requests.length, compacts: app.runner.compactRequests.length });

describe("every Claude call", () => {
  it("runs on the Model and Effort the Settings give", async () => {
    harness = await createTestApp();
    saveModelList(harness);
    await studiedInEnglish(harness);
    expect(callsSince(harness, { steps: 0, compacts: 0 }).steps).toEqual([
      { step: "brief", model: "default", effort: "high" },
      { step: "buildRound", model: "default", effort: "high" },
      { step: "lesson", model: "default", effort: "high" },
    ]);
    await setModel(harness, { model: "claude-sonnet-5-5", effort: "low" });
    const before = mark(harness);

    await send(harness, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });
    await send(harness, { type: "hint", questionId: "r1q2" });
    await send(harness, { type: "sideQuestion", question: "What is rain?" });
    await send(harness, { type: "simplify", target: { kind: "briefing" } });
    await send(harness, { type: "writeSummary" });
    await send(harness, { type: "compact" });
    await send(harness, { type: "learnSideQuestion", question: "Why salt?" });
    await send(harness, { type: "regenerateLesson", lessonNumber: 1 });
    await send(harness, { type: "learnCompact" });
    await setLanguage(harness, "zh");
    await send(harness, { type: "translateSession" });

    const { steps, compacts } = callsSince(harness, before);
    expect(new Set(steps.map(({ step }) => step))).toEqual(
      new Set(["grade", "hint", "sideQuestion", "simplify", "summarize", "lesson", "translate"]),
    );
    for (const call of steps) expect(call).toEqual({ step: call.step, model: "claude-sonnet-5-5", effort: "low" });
    expect(compacts).toEqual([
      { model: "claude-sonnet-5-5", effort: "low" },
      { model: "claude-sonnet-5-5", effort: "low" },
    ]);
  });

  it("runs Sessions made before a change on the new Model", async () => {
    harness = await createTestApp();
    saveModelList(harness);
    await studiedInEnglish(harness);
    harness.restart();
    await setModel(harness, { model: "claude-fable-5-2", effort: "max" });
    const before = mark(harness);

    await send(harness, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });

    expect(callsSince(harness, before).steps).toEqual([{ step: "grade", model: "claude-fable-5-2", effort: "max" }]);
  });

  it("sends no Effort on a Model without effort, nor on one offering neither the saved Effort nor high", async () => {
    harness = await createTestApp();
    saveModelList(harness);
    await studiedInEnglish(harness);
    await setModel(harness, { model: "claude-haiku-5" });
    const before = mark(harness);

    await send(harness, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });
    await send(harness, { type: "compact" });
    await setModel(harness, { model: "claude-fable-5-2" });
    await send(harness, { type: "learnSideQuestion", question: "Why salt?" });

    const sent = [
      ...harness.runner.requests.slice(before.steps),
      ...harness.runner.compactRequests.slice(before.compacts),
    ];
    expect(sent).toHaveLength(3);
    for (const request of sent) expect("effort" in request && request.effort !== undefined).toBe(false);
    expect(sent.map(({ model }) => model)).toEqual(["claude-haiku-5", "claude-fable-5-2", "claude-haiku-5"]);
  });

  it("keeps a running call on the Model it started with, and runs the next on the new one", async () => {
    harness = await createTestApp();
    saveModelList(harness);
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

    // The change is saved at once: it doesn't wait for the running call.
    const changed = await setModel(harness, { model: "claude-sonnet-5-5", effort: "medium" });
    expect(changed.status).toBe(200);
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

    expect(harness.runner.requestsFor("grade").map(({ model, effort }) => ({ model, effort }))).toEqual([
      { model: "default", effort: "high" },
      { model: "claude-sonnet-5-5", effort: "medium" },
    ]);
  });
});

describe("a Session made before the Model was a Setting", () => {
  it("loads with its model, Fable 5.1 say, and loses the key on its next write", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: id, files: [water] });
    await harness.whenIdle(id);
    const file = join(harness.folders.sessionsFolder, id, "session.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), model: "claude-fable-5-1" }));
    harness.restart();

    const view = await readView(harness, id);
    expect(view.session.title).toBe(id);
    expect(view.session).not.toHaveProperty("model");
    await send(harness, { type: "renameSession", title: "Rain" });

    expect(JSON.parse(readFileSync(file, "utf8"))).not.toHaveProperty("model");
    await send(harness, { type: "acceptBriefing" });
    expect(harness.runner.requestsFor("buildRound")[0]?.model).toBe("claude-opus-5-5");
  });
});
