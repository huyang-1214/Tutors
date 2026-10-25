import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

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

// A Session on Opus 5.5 at its Briefing.
async function atBriefing(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  await postSession(app, {
    name: "Water cycle",
    model: "claude-opus-5-5",
    files: [{ name: "water.pdf", content: "%PDF-1.4 water" }],
  });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

describe("switching the model", () => {
  it("keeps the chosen model on the Session", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    const response = await sendCommand(harness, id, { type: "setModel", model: "claude-sonnet-5-5" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.session.model).toBe("claude-sonnet-5-5");
    expect(view.busy).toBeNull();
    harness.restart();
    expect((await readView(harness, id)).session.model).toBe("claude-sonnet-5-5");
  });

  it("waits behind the running Claude call and takes effect from the next one", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    harness.setReply("buildRound", (request) => ({
      questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
    }));
    await sendCommand(harness, id, { type: "acceptBriefing" });
    const gate = gatedReply({
      verdicts: [{ ideaId: "i1", verdict: "correct" }],
      feedback: "Yes: the sun heats the water into vapour.",
      quote: { text: "The sun turns sea water into vapour.", location: { file: "water.pdf", page: 1 } },
    });
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, id, {
      type: "answer",
      questionId: "r1q1",
      answer: "The sun heats sea water.",
    });
    await gate.reached;
    const switching = sendCommand(harness, id, { type: "setModel", model: "claude-sonnet-5-5" });
    const whileGrading = await readView(harness, id);
    expect(whileGrading.session.model).toBe("claude-opus-5-5");
    expect(whileGrading.busy).not.toBeNull();
    gate.release();
    expect((await grading).status).toBe(200);
    const switched = await switching;
    expect(switched.status).toBe(200);
    expect((await switched.json()).session.model).toBe("claude-sonnet-5-5");

    harness.setReply("grade", () => ({
      verdicts: [{ ideaId: "i2", verdict: "correct" }],
      feedback: "Yes: vapour cools into clouds.",
      quote: { text: "Vapour cools into clouds.", location: { file: "water.pdf", page: 2 } },
    }));
    await sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Vapour cools and becomes clouds." });

    const [first, second] = harness.runner.requestsFor("grade");
    expect(first?.model).toBe("claude-opus-5-5");
    expect(second?.model).toBe("claude-sonnet-5-5");
  });

  it("offers Claude Fable 5.1, used from the next Claude call", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    const response = await sendCommand(harness, id, { type: "setModel", model: "claude-fable-5-1" });
    expect(response.status).toBe(200);
    await sendCommand(harness, id, { type: "acceptBriefing" });

    expect(harness.runner.requestsFor("buildRound")[0]?.model).toBe("claude-fable-5-1");
  });

  it("refuses a model the app doesn't offer", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    const response = await sendCommand(harness, id, { type: "setModel", model: "gpt" });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request." });
    expect((await readView(harness, id)).session.model).toBe("claude-opus-5-5");
  });
});

describe("effort", () => {
  // The app sets it on every call, so the learner's own Claude Code /effort choice never leaks into a Session.
  it("asks every Claude step and Compact for high effort, on any model", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    await sendCommand(harness, id, { type: "setModel", model: "claude-sonnet-5-5" });
    await sendCommand(harness, id, { type: "acceptBriefing" });
    await sendCommand(harness, id, { type: "compact" });

    expect(harness.runner.requests.map(({ step, effort }) => ({ step, effort }))).toEqual([
      { step: "brief", effort: "high" },
      { step: "buildRound", effort: "high" },
    ]);
    expect(harness.runner.compactRequests.map(({ effort }) => effort)).toEqual(["high"]);
  });
});
