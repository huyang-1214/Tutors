import { afterEach, describe, expect, it } from "vitest";
import { ModelUnavailableError } from "../claude/runner";
import {
  createTestApp,
  postSession,
  readView,
  saveModelList,
  sendCommand,
  setLanguage,
  setModel,
  type TestApp,
} from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: [
    {
      title: "Evaporation",
      description: "The sun turns sea water into vapour.",
      sources: [{ file: "water.pdf", page: 1 }],
    },
    { title: "Condensation", description: "Vapour cools into clouds.", sources: [{ file: "water.pdf", page: 2 }] },
    { title: "Rain", description: "Clouds drop water as rain.", sources: [{ file: "water.pdf", page: 3 }] },
    { title: "Rivers", description: "Rain runs back to the sea.", sources: [{ file: "water.pdf", page: 4 }] },
    { title: "Ice", description: "Some water is stored as ice.", sources: [{ file: "water.pdf", page: 5 }] },
  ],
  glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
};

const newSession = { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] };

// The Agent SDK's own words for a Model the API doesn't know or the login can't use (Claude Code 2.1.307): with no
// newer model of the family to suggest, and with one.
const unknownModel =
  "There's an issue with the selected model (claude-fable-5-1). It may not exist or you may not have access to it. Run --model to pick a different model.";
const unavailableModel =
  "The model claude-fable-5-1 is not available on your firstParty deployment. Try --model to switch to claude-fable-5-2, or ask your admin to enable this model.";

// The Briefing fails with `error`, so the new Session shows it with Retry.
async function briefingFailingWith(app: TestApp, error: Error): Promise<{ command: unknown; message: string }> {
  app.setReply("brief", () => {
    throw error;
  });
  await postSession(app, newSession);
  await app.whenIdle("Water cycle");
  return (await readView(app, "Water cycle")).error;
}

describe("a Claude call failing on a Model the SDK says is unavailable or unknown", () => {
  it.each([
    ["unknown", unknownModel],
    ["not available", unavailableModel],
  ])("shows the SDK's error, then points to Settings (%s)", async (_case, message) => {
    harness = await createTestApp();

    const error = await briefingFailingWith(harness, new Error(message));

    expect(error).toEqual({
      command: { type: "start" },
      message: `${message} Choose another Model in Settings (try Update models).`,
    });
  });

  it("points to Settings in Chinese when that is the Language", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");

    const error = await briefingFailingWith(harness, new Error(unknownModel));

    expect(error.message).toBe(`${unknownModel}请在设置里选择其他模型（可以试试“更新模型”）。`);
  });

  it("points to Settings when the runner says so itself, whatever the SDK's wording", async () => {
    harness = await createTestApp();
    const bedrock = "API Error (claude-fable-5-1): The provided model id is invalid";

    const error = await briefingFailingWith(harness, new ModelUnavailableError("claude-fable-5-1", bedrock));

    expect(error.message).toBe(`${bedrock}. Choose another Model in Settings (try Update models).`);
  });

  it("names the Model in the Language when the SDK gave no words for it", async () => {
    harness = await createTestApp();

    const error = await briefingFailingWith(harness, new ModelUnavailableError("claude-fable-5-1"));

    expect(error.message).toBe(
      "The model claude-fable-5-1 is unavailable. Choose another Model in Settings (try Update models).",
    );
  });

  it("names the Model in Chinese when the SDK gave no words for it and that is the Language", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");

    const chinese = await briefingFailingWith(harness, new ModelUnavailableError("claude-fable-5-1"));

    expect(chinese.message).toBe("模型 claude-fable-5-1 不可用。请在设置里选择其他模型（可以试试“更新模型”）。");
  });

  it("points to Settings when compacting fails on the Model", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    await postSession(harness, newSession);
    await harness.whenIdle("Water cycle");
    harness.setCompact(() => {
      throw new Error(unknownModel);
    });

    const view = await (await sendCommand(harness, "Water cycle", { type: "compact" })).json();

    expect(view.error).toEqual({
      command: { type: "compact" },
      message: `${unknownModel} Choose another Model in Settings (try Update models).`,
    });
  });

  it("leaves the Model and Effort Settings as they were", async () => {
    harness = await createTestApp();
    saveModelList(harness);
    await setModel(harness, { model: "claude-fable-5-2", effort: "max" });
    const before = await (await harness.request("/api/settings")).json();

    await briefingFailingWith(harness, new Error(unknownModel));

    expect(await (await harness.request("/api/settings")).json()).toEqual(before);
    harness.restart();
    expect(await (await harness.request("/api/settings")).json()).toEqual(before);
  });
});

describe("a Claude call failing for another reason", () => {
  it.each([
    "Claude didn't return a structured reply for brief (error_during_execution)",
    "API Error: Overloaded. The API is at capacity — this is usually temporary. Try again in a moment.",
    "The model's reply was cut short.",
  ])("shows its error as before: %s", async (message) => {
    harness = await createTestApp();

    const error = await briefingFailingWith(harness, new Error(message));

    expect(error).toEqual({ command: { type: "start" }, message });
  });
});
