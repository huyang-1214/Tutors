import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { GlossaryTerm } from "../../shared/schemas";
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

// A Session at Round 1: five Warm-up Questions, r1q1 to r1q5, one per Key idea i1 to i5. The Briefing's glossary is
// "Vapour" unless a test gives another.
async function inRoundOne(app: TestApp, glossary: GlossaryTerm[] = briefReply.glossary): Promise<string> {
  app.setReply("brief", () => ({ ...briefReply, glossary }));
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
  }));
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

const answerReply = {
  answer: "Clouds form when vapour cools high up.",
  location: { file: "docs/extracted/water.pdf.md", page: 2 },
  isHint: false,
};

const glossaryFile = (app: TestApp, sessionId: string) =>
  readFile(join(app.folders.sessionsFolder, sessionId, "GLOSSARY.md"), "utf8");

describe("asking a Side question", () => {
  it("sends the Questions still open, keeps Claude's answer and leaves every Status and Level as it was", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("grade", () => ({ verdicts: [{ ideaId: "i1", verdict: "correct" }], feedback: "Right." }));
    await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "The sun heats the sea." });
    harness.setReply("sideQuestion", () => answerReply);
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "sideQuestion", question: "  How do clouds form?  " });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.sideQuestions).toEqual([
      {
        question: "How do clouds form?",
        answer: "Clouds form when vapour cools high up.",
        location: { file: "water.pdf", page: 2 },
        isHint: false,
      },
    ]);
    expect(view.grill.ideaProgress).toEqual(before.grill.ideaProgress);
    expect(view.grill.rounds).toEqual(before.grill.rounds);
    expect(view.grill.stage).toBe("active");

    const [request] = harness.runner.requestsFor("sideQuestion");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      question: "How do clouds form?",
      openQuestions: [
        { questionId: "r1q2", question: "Question 2?" },
        { questionId: "r1q3", question: "Question 3?" },
        { questionId: "r1q4", question: "Question 4?" },
        { questionId: "r1q5", question: "Question 5?" },
      ],
    });
    expect(request?.prompt).toBe(
      [
        "Step: side question.",
        "The learner asks: How do clouds form?",
        "Questions the learner still has to answer:",
        "- Question 2?",
        "- Question 3?",
        "- Question 4?",
        "- Question 5?",
        "If answering would give away the answer to one of those questions, reply with a hint for it instead and set isHint to true.",
        "Otherwise answer from the documents in plain words, with the location you took it from, and set isHint to false.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
  });

  it("keeps a Hint for an open Question marked as a Hint, and merges Claude's new glossary terms", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("sideQuestion", () => ({
      answer: "Think about what warmth does to water.",
      isHint: true,
      newGlossaryTerms: [
        { term: "vapour", definition: "A second definition, ignored: the term is known." },
        { term: "Humidity", definition: "How much vapour the air holds.", source: { file: "water.pdf", page: 2 } },
      ],
    }));

    const view = await (
      await sendCommand(harness, id, { type: "sideQuestion", question: "What does the sun do to the sea?" })
    ).json();

    expect(view.grill.sideQuestions).toEqual([
      { question: "What does the sun do to the sea?", answer: "Think about what warmth does to water.", isHint: true },
    ]);
    expect(view.grill.rounds[0].questions[0]).toMatchObject({ hints: [], gaveUp: false });
    expect(view.session.glossary.map(({ term }: { term: string }) => term)).toEqual(["Vapour", "Humidity"]);
    expect(await glossaryFile(harness, id)).toContain("**Humidity**:");
  });

  it("keeps every answer, in the order asked", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("sideQuestion", (request) => ({ answer: `About: ${request.context.question}`, isHint: false }));

    await sendCommand(harness, id, { type: "sideQuestion", question: "First?" });
    await sendCommand(harness, id, { type: "sideQuestion", question: "Second?" });

    const view = await readView(harness, id);
    expect(view.grill.sideQuestions.map(({ question }: { question: string }) => question)).toEqual([
      "First?",
      "Second?",
    ]);
  });

  it("says it is asking Claude while Claude works", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const gate = gatedReply(answerReply);
    harness.setReply("sideQuestion", gate.reply);

    const asking = sendCommand(harness, id, { type: "sideQuestion", question: "How do clouds form?" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "sideQuestion", question: "How do clouds form?" },
      message: "Asking Claude…",
    });
    gate.release();
    expect((await (await asking).json()).busy).toBeNull();
  });

  it("refuses a blank question with a rule error, before any Claude call", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "sideQuestion", question: "   " });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Write a question first." });
    expect(harness.runner.requestsFor("sideQuestion")).toHaveLength(0);
    expect(await readView(harness, id)).toEqual(before);
  });

  it("shows a failed answer with Retry and keeps nothing of it", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("sideQuestion", () => ({ answer: "" }));

    const view = await (await sendCommand(harness, id, { type: "sideQuestion", question: "Why?" })).json();

    expect(view.error).toMatchObject({ command: { type: "sideQuestion", question: "Why?" } });
    expect(view.error.message).toMatch(/^Claude's sideQuestion reply was invalid twice/);
    expect(view.grill.sideQuestions).toEqual([]);
  });
});

describe("editing the Session glossary", () => {
  // Round 1, with a second term to edit around.
  const withTwoTerms = (app: TestApp) =>
    inRoundOne(app, [...briefReply.glossary, { term: "Cloud", definition: "Water drops floating in the air." }]);

  it("rewords a term and its definition in place, keeping its location, and re-renders the glossary file", async () => {
    harness = await createTestApp();
    const id = await withTwoTerms(harness);

    const response = await sendCommand(harness, id, {
      type: "editGlossaryTerm",
      term: "Vapour",
      newTerm: " Water vapour ",
      definition: " Water as an invisible gas. ",
    });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.session.glossary).toEqual([
      {
        term: "Water vapour",
        definition: "Water as an invisible gas.",
        source: { file: "water.pdf", page: 1 },
        editedByYou: true,
      },
      { term: "Cloud", definition: "Water drops floating in the air." },
    ]);
    harness.restart();
    expect((await readView(harness, id)).session.glossary[0].term).toBe("Water vapour");
    const file = await glossaryFile(harness, id);
    expect(file).toContain("**Water vapour**:\nWater as an invisible gas.");
    expect(file).not.toContain("**Vapour**");
  });

  it("deletes a term, without asking Claude", async () => {
    harness = await createTestApp();
    const id = await withTwoTerms(harness);

    const view = await (await sendCommand(harness, id, { type: "deleteGlossaryTerm", term: "Vapour" })).json();

    expect(view.session.glossary).toEqual([{ term: "Cloud", definition: "Water drops floating in the air." }]);
    expect((await readView(harness, id)).session.glossary).toEqual(view.session.glossary);
    expect(await glossaryFile(harness, id)).not.toContain("Vapour");
    expect(harness.runner.requests.map(({ step }) => step)).toEqual(["brief", "buildRound"]);
  });

  it("renders an emptied glossary file as having no terms", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);

    await sendCommand(harness, id, { type: "deleteGlossaryTerm", term: "Vapour" });

    expect(await glossaryFile(harness, id)).toBe("# Session glossary\n\nNo terms yet.\n");
  });

  it.each([
    [
      "a blank term",
      { type: "editGlossaryTerm", term: "Vapour", newTerm: " ", definition: "Gas." },
      "Give the term and its definition.",
    ],
    [
      "a blank definition",
      { type: "editGlossaryTerm", term: "Vapour", newTerm: "Vapour", definition: "" },
      "Give the term and its definition.",
    ],
    [
      "a term already in the glossary",
      { type: "editGlossaryTerm", term: "Vapour", newTerm: "cloud", definition: "Gas." },
      "“cloud” is already in the glossary.",
    ],
    [
      "an edit of an unknown term",
      { type: "editGlossaryTerm", term: "Snow", newTerm: "Snow", definition: "Frozen rain." },
      "There is no “Snow” in the glossary.",
    ],
    [
      "a delete of an unknown term",
      { type: "deleteGlossaryTerm", term: "Snow" },
      "There is no “Snow” in the glossary.",
    ],
  ])("refuses %s with a rule error, changing nothing", async (_, command, error) => {
    harness = await createTestApp();
    const id = await withTwoTerms(harness);
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, command);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(await readView(harness, id)).toEqual(before);
  });

  it("lets a term change only its case", async () => {
    harness = await createTestApp();
    const id = await withTwoTerms(harness);

    const view = await (
      await sendCommand(harness, id, {
        type: "editGlossaryTerm",
        term: "Cloud",
        newTerm: "cloud",
        definition: "Water drops floating in the air.",
      })
    ).json();

    expect(view.session.glossary[1].term).toBe("cloud");
  });
});
