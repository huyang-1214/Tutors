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

// A Session at its Briefing.
async function atBriefing(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

// A Session at Round 1: five Warm-up Questions, r1q1 to r1q5, with r1q1 answered wrong.
async function withFeedback(app: TestApp): Promise<string> {
  const id = await atBriefing(app);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
  }));
  await sendCommand(app, id, { type: "acceptBriefing" });
  app.setReply("grade", () => ({
    verdicts: [{ ideaId: "i1", verdict: "wrong" }],
    feedback: "Evaporation is the sun heating water into vapour.",
    quote: { text: "The sun turns sea water into vapour.", location: { file: "water.pdf", page: 1 } },
  }));
  await sendCommand(app, id, { type: "answer", questionId: "r1q1", answer: "Rain." });
  return id;
}

describe("simplifying the Briefing", () => {
  it("asks wait-what to restate the summary and keeps the simpler version beside it", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    harness.setReply("simplify", () => ({ simpler: "Water goes round and round." }));

    const response = await sendCommand(harness, id, { type: "simplify", target: { kind: "briefing" } });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.session.briefing).toEqual({
      summary: "Water moves between sea, sky and land.",
      simplerSummary: "Water goes round and round.",
    });
    harness.restart();
    expect((await readView(harness, id)).session.briefing.simplerSummary).toBe("Water goes round and round.");

    const [request] = harness.runner.requestsFor("simplify");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.prompt).toBe(
      '/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n' +
        "Water moves between sea, sky and land.",
    );
  });
});

describe("simplifying a Side question's answer", () => {
  it("restates the answer at that place in the list and keeps it on that answer", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    harness.setReply("sideQuestion", (request) => ({ answer: `About ${request.context.question}`, isHint: false }));
    await sendCommand(harness, id, { type: "sideQuestion", question: "clouds" });
    await sendCommand(harness, id, { type: "sideQuestion", question: "rain" });
    harness.setReply("simplify", () => ({ simpler: "Rain is water falling." }));

    const view = await (
      await sendCommand(harness, id, { type: "simplify", target: { kind: "sideAnswer", sideQuestionIndex: 1 } })
    ).json();

    expect(view.error).toBeNull();
    expect(view.grill.sideQuestions).toEqual([
      { question: "clouds", answer: "About clouds", isHint: false },
      { question: "rain", answer: "About rain", isHint: false, simpler: "Rain is water falling." },
    ]);
    expect(harness.runner.requestsFor("simplify")[0]?.prompt).toBe(
      '/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\nAbout rain',
    );
  });
});

describe("simplifying feedback", () => {
  it("restates a closed Question's feedback and keeps it on that Question, changing nothing else", async () => {
    harness = await createTestApp();
    const id = await withFeedback(harness);
    const before = await readView(harness, id);
    harness.setReply("simplify", () => ({ simpler: "The sun warms water until it floats up." }));

    const view = await (
      await sendCommand(harness, id, { type: "simplify", target: { kind: "feedback", questionId: "r1q1" } })
    ).json();

    expect(view.error).toBeNull();
    const [first, ...others] = view.grill.rounds[0].questions;
    expect(first).toEqual({
      ...before.grill.rounds[0].questions[0],
      simplerFeedback: "The sun warms water until it floats up.",
    });
    expect(others).toEqual(before.grill.rounds[0].questions.slice(1));
    expect(view.grill.ideaProgress).toEqual(before.grill.ideaProgress);
    expect(harness.runner.requestsFor("simplify")[0]?.prompt).toBe(
      '/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n' +
        "Evaporation is the sun heating water into vapour.",
    );
  });

  it("restates the explanation of a Question given up on", async () => {
    harness = await createTestApp();
    const id = await withFeedback(harness);
    harness.setReply("explain", () => ({
      explanation: "Condensation is vapour cooling into drops.",
      quote: { text: "Vapour cools into clouds.", location: { file: "water.pdf", page: 2 } },
    }));
    await sendCommand(harness, id, { type: "giveUp", questionId: "r1q2" });
    harness.setReply("simplify", () => ({ simpler: "Cold air turns vapour into drops." }));

    const view = await (
      await sendCommand(harness, id, { type: "simplify", target: { kind: "feedback", questionId: "r1q2" } })
    ).json();

    expect(view.grill.rounds[0].questions[1].simplerFeedback).toBe("Cold air turns vapour into drops.");
    expect(harness.runner.requestsFor("simplify")[0]?.prompt).toBe(
      '/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n' +
        "Condensation is vapour cooling into drops.",
    );
  });
});

describe("refusing to simplify", () => {
  it.each([
    [
      "the feedback of an open Question",
      { kind: "feedback", questionId: "r1q2" },
      "Answer that question first: only its feedback can be said again, simpler.",
    ],
    ["the feedback of an unknown Question", { kind: "feedback", questionId: "r9q1" }, "There is no question r9q1."],
    ["an unknown Side question", { kind: "sideAnswer", sideQuestionIndex: 0 }, "There is no such Side question."],
  ])("refuses %s with a rule error, before any Claude call", async (_, target, error) => {
    harness = await createTestApp();
    const id = await withFeedback(harness);
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "simplify", target });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(harness.runner.requestsFor("simplify")).toHaveLength(0);
    expect(await readView(harness, id)).toEqual(before);
  });
});

describe("while Claude simplifies", () => {
  it("says it is simplifying, then shows the simpler version", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    const gate = gatedReply({ simpler: "Water goes round." });
    harness.setReply("simplify", gate.reply);

    const simplifying = sendCommand(harness, id, { type: "simplify", target: { kind: "briefing" } });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "simplify", target: { kind: "briefing" } },
      message: "Simplifying…",
    });
    gate.release();
    const view = await (await simplifying).json();
    expect(view.busy).toBeNull();
    expect(view.session.briefing.simplerSummary).toBe("Water goes round.");
  });

  it("shows a failed simplify with Retry and keeps nothing of it", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    harness.setReply("simplify", () => ({ simpler: "" }));

    const view = await (await sendCommand(harness, id, { type: "simplify", target: { kind: "briefing" } })).json();

    expect(view.error).toMatchObject({ command: { type: "simplify", target: { kind: "briefing" } } });
    expect(view.error.message).toMatch(/^Claude's simplify reply was invalid twice/);
    expect(view.session.briefing.simplerSummary).toBeUndefined();
  });
});
