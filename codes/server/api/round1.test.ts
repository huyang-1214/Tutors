import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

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

async function briefedSession(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  await postSession(app, { name: "Water cycle", directions: "Focus on rain.", files: [water] });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

describe("editing the Briefing", () => {
  it("saves reworded, removed and added Key ideas in the order sent, dropping blank titles", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);

    const response = await sendCommand(harness, id, {
      type: "updateBriefing",
      ideas: [
        { id: "i2", title: "  Clouds ", description: " Vapour cools into clouds of droplets. " },
        { id: "i1", title: "Evaporation", description: "The sun turns sea water into vapour." },
        { title: "Snow", description: "Cold clouds drop snow." },
        { title: "   ", description: "A card left blank." },
        { id: "i5", title: "Ice", description: "Some water is stored as ice." },
      ],
    });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.session.ideas).toEqual([
      {
        id: "i2",
        title: "Clouds",
        description: "Vapour cools into clouds of droplets.",
        sources: [{ file: "water.pdf", page: 2 }],
        rewordedByYou: true,
      },
      {
        id: "i1",
        title: "Evaporation",
        description: "The sun turns sea water into vapour.",
        sources: [{ file: "water.pdf", page: 1 }],
      },
      { id: "i6", title: "Snow", description: "Cold clouds drop snow.", sources: [], addedByYou: true },
      {
        id: "i5",
        title: "Ice",
        description: "Some water is stored as ice.",
        sources: [{ file: "water.pdf", page: 5 }],
      },
    ]);
    expect((await readView(harness, id)).session.ideas).toEqual(view.session.ideas);
    expect(view.grill.stage).toBe("briefing");
    expect(harness.runner.requests.map((request) => request.step)).toEqual(["brief"]);
  });

  it.each([
    ["no ideas", []],
    ["only blank titles", [{ id: "i1", title: " ", description: "Still described." }]],
  ])("refuses to keep %s with a rule error, changing nothing", async (_case, ideas) => {
    harness = await createTestApp();
    const id = await briefedSession(harness);

    const response = await sendCommand(harness, id, { type: "updateBriefing", ideas });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Keep at least one key idea." });
    const view = await readView(harness, id);
    expect(view.session.ideas).toHaveLength(5);
    expect(view.error).toBeNull();
  });
});

const roundReply = (count: number) => ({
  questions: Array.from({ length: count }, (_, index) => ({ number: index + 1, text: `Question ${index + 1}?` })),
});

describe("Round 1", () => {
  it("is built by Claude after accepting the Briefing: one Warm-up Question per Key idea, Grill active", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    harness.setReply("buildRound", () => ({
      ...roundReply(5),
      newGlossaryTerms: [
        { term: "vapour", definition: "Already known." },
        { term: "Droplet", definition: "A tiny drop of water.", source: { file: "docs/water.pdf", page: 2 } },
      ],
    }));

    const response = await sendCommand(harness, id, { type: "acceptBriefing" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill).toMatchObject({ stage: "active", sdkSessionId: "scripted-conversation-1" });
    expect(view.grill.ideaProgress).toEqual(
      ["i1", "i2", "i3", "i4", "i5"].map((ideaId) => ({ ideaId, status: "unseen", level: 1 })),
    );
    expect(view.grill.rounds).toEqual([
      {
        number: 1,
        kind: "normal",
        questions: [
          { id: "r1q1", text: "Question 1?", ideaIds: ["i1"], level: 1, hints: [], gaveUp: false },
          { id: "r1q2", text: "Question 2?", ideaIds: ["i2"], level: 1, hints: [], gaveUp: false },
          { id: "r1q3", text: "Question 3?", ideaIds: ["i3"], level: 1, hints: [], gaveUp: false },
          { id: "r1q4", text: "Question 4?", ideaIds: ["i4"], level: 1, hints: [], gaveUp: false },
          { id: "r1q5", text: "Question 5?", ideaIds: ["i5"], level: 1, hints: [], gaveUp: false },
        ],
      },
    ]);
    expect(view.session.glossary).toEqual([
      { term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } },
      { term: "Droplet", definition: "A tiny drop of water.", source: { file: "water.pdf", page: 2 } },
    ]);

    // No idea was added, so no sources were looked up.
    expect(harness.runner.requests.map((request) => request.step)).toEqual(["brief", "buildRound"]);
    const [request] = harness.runner.requestsFor("buildRound");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      round: 1,
      kind: "normal",
      slots: [
        { number: 1, level: 1, ideas: [{ id: "i1", title: "Evaporation" }] },
        { number: 2, level: 1, ideas: [{ id: "i2", title: "Condensation" }] },
        { number: 3, level: 1, ideas: [{ id: "i3", title: "Rain" }] },
        { number: 4, level: 1, ideas: [{ id: "i4", title: "Rivers" }] },
        { number: 5, level: 1, ideas: [{ id: "i5", title: "Ice" }] },
      ],
    });
    expect(request?.prompt).toBe(
      [
        "Step: round 1.",
        "Write exactly one question per numbered slot, at its level.",
        "Where an idea was asked before (listed under it), come at it from a new angle: a different question, never the earlier one reworded.",
        "1. Warm-up, level 1",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "2. Warm-up, level 1",
        "- i2: Condensation. Vapour cools into clouds.",
        "3. Warm-up, level 1",
        "- i3: Rain. Clouds drop water as rain.",
        "4. Warm-up, level 1",
        "- i4: Rivers. Rain runs back to the sea.",
        "5. Warm-up, level 1",
        "- i5: Ice. Some water is stored as ice.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Return the questions with their slot number and text.",
      ].join("\n"),
    );
  });

  it("asks once more when the Questions aren't numbered exactly as the slots, and keeps them in slot order", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    const replies = [
      { questions: [1, 2, 3, 4, 6].map((number) => ({ number, text: `Question ${number}?` })) },
      { questions: [5, 4, 3, 2, 1].map((number) => ({ number, text: `Question ${number}?` })) },
    ];
    harness.setReply("buildRound", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    const [first, retry] = harness.runner.requestsFor("buildRound");
    expect(retry?.prompt).toBe(
      `${first?.prompt}\n\nYour previous reply was rejected: number the questions 1 to 5, once each (got 1, 2, 3, 4, 6).\nReply again with valid JSON for this step.`,
    );
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions.map((q: { id: string; text: string }) => [q.id, q.text])).toEqual([
      ["r1q1", "Question 1?"],
      ["r1q2", "Question 2?"],
      ["r1q3", "Question 3?"],
      ["r1q4", "Question 4?"],
      ["r1q5", "Question 5?"],
    ]);
  });

  it("shows a Round Claude couldn't build as an error whose Retry builds it, with Grill still at its Briefing", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    harness.setReply("buildRound", () => roundReply(4));

    const failed = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(failed.error).toEqual({
      command: { type: "acceptBriefing" },
      message: "Claude's buildRound reply was invalid twice: number the questions 1 to 5, once each (got 1, 2, 3, 4).",
    });
    expect(failed.grill).toMatchObject({ stage: "briefing", rounds: [] });

    harness.setReply("buildRound", () => roundReply(5));
    const retried = await (await sendCommand(harness, id, failed.error.command)).json();

    expect(retried.error).toBeNull();
    expect(retried.grill.stage).toBe("active");
    expect(retried.grill.rounds[0].questions).toHaveLength(5);
  });
});

describe("Key ideas the learner added", () => {
  const edited = {
    type: "updateBriefing",
    ideas: [
      { id: "i1", title: "Evaporation", description: "The sun turns sea water into vapour." },
      { title: "Snow", description: "Cold clouds drop snow." },
      { id: "i3", title: "Rain", description: "Clouds drop water as rain." },
      { title: "Volcanoes", description: "Volcanoes make it rain." },
    ],
  };

  it("are looked up in the Documents on Start; one they don't cover is flagged and Grill stays at the Briefing until Start again", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    await sendCommand(harness, id, edited);
    const gate = gatedReply({
      ideas: [
        { ideaId: "i7", sources: [] },
        { ideaId: "i6", sources: [{ file: "docs/water.pdf", page: 6 }] },
      ],
    });
    harness.setReply("findSources", gate.reply);

    const accepting = sendCommand(harness, id, { type: "acceptBriefing" });
    await gate.reached;
    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "acceptBriefing" },
      message: "Looking for your ideas in the documents…",
    });
    gate.release();
    const stopped = await (await accepting).json();

    expect(stopped.error).toBeNull();
    expect(stopped.grill).toMatchObject({ stage: "briefing", sdkSessionId: "scripted-conversation-1", rounds: [] });
    expect(stopped.session.ideas).toEqual([
      {
        id: "i1",
        title: "Evaporation",
        description: "The sun turns sea water into vapour.",
        sources: [{ file: "water.pdf", page: 1 }],
      },
      {
        id: "i6",
        title: "Snow",
        description: "Cold clouds drop snow.",
        sources: [{ file: "water.pdf", page: 6 }],
        addedByYou: true,
      },
      { id: "i3", title: "Rain", description: "Clouds drop water as rain.", sources: [{ file: "water.pdf", page: 3 }] },
      {
        id: "i7",
        title: "Volcanoes",
        description: "Volcanoes make it rain.",
        sources: [],
        addedByYou: true,
        notInDocuments: true,
      },
    ]);
    expect(harness.runner.requestsFor("buildRound")).toHaveLength(0);
    const [request] = harness.runner.requestsFor("findSources");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      ideas: [
        { id: "i6", title: "Snow", description: "Cold clouds drop snow." },
        { id: "i7", title: "Volcanoes", description: "Volcanoes make it rain." },
      ],
    });
    expect(request?.prompt).toBe(
      [
        "Step: sources.",
        "The learner added these key ideas. For each, find where the documents support it.",
        "- i6: Snow. Cold clouds drop snow.",
        "- i7: Volcanoes. Volcanoes make it rain.",
        "Return every idea with its source locations; give an empty list when the documents don't cover it.",
      ].join("\n"),
    );

    // Start again keeps the flagged idea and goes on to Round 1 without looking it up again.
    harness.setReply("buildRound", () => roundReply(4));
    const started = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(started.error).toBeNull();
    expect(harness.runner.requestsFor("findSources")).toHaveLength(1);
    expect(started.grill.stage).toBe("active");
    expect(started.grill.rounds[0].questions.map((q: { ideaIds: string[] }) => q.ideaIds)).toEqual([
      ["i1"],
      ["i6"],
      ["i3"],
      ["i7"],
    ]);
  });

  it("goes straight on to Round 1 when the Documents cover every added idea", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    await sendCommand(harness, id, edited);
    harness.setReply("findSources", (request) => ({
      ideas: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, sources: [{ file: "water.pdf", page: 9 }] })),
    }));
    harness.setReply("buildRound", () => roundReply(4));

    const view = await (await sendCommand(harness, id, { type: "acceptBriefing" })).json();

    expect(harness.runner.requests.map((request) => request.step)).toEqual(["brief", "findSources", "buildRound"]);
    expect(view.grill.stage).toBe("active");
    expect(view.session.ideas.filter((idea: { notInDocuments?: boolean }) => idea.notInDocuments)).toEqual([]);
  });

  it("asks once more when the reply doesn't give exactly the added ideas", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    await sendCommand(harness, id, edited);
    const replies = [
      { ideas: [{ ideaId: "i6", sources: [] }] },
      {
        ideas: [
          { ideaId: "i6", sources: [] },
          { ideaId: "i7", sources: [] },
        ],
      },
    ];
    harness.setReply("findSources", () => replies.shift());

    await sendCommand(harness, id, { type: "acceptBriefing" });

    const [, retry] = harness.runner.requestsFor("findSources");
    expect(retry?.prompt).toContain(
      "Your previous reply was rejected: give sources for exactly i6, i7, once each (got i6).",
    );
  });

  it("are looked up again once reworded", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    await sendCommand(harness, id, edited);
    harness.setReply("findSources", (request) => ({
      ideas: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, sources: [] })),
    }));
    await sendCommand(harness, id, { type: "acceptBriefing" });

    const reworded = await sendCommand(harness, id, {
      type: "updateBriefing",
      ideas: [
        { id: "i6", title: "Snow", description: "Cold clouds drop snow." },
        { id: "i7", title: "Volcanic ash", description: "Ash from volcanoes seeds clouds." },
      ],
    });
    const { session } = await reworded.json();

    expect(session.ideas).toEqual([
      {
        id: "i6",
        title: "Snow",
        description: "Cold clouds drop snow.",
        sources: [],
        addedByYou: true,
        notInDocuments: true,
      },
      {
        id: "i7",
        title: "Volcanic ash",
        description: "Ash from volcanoes seeds clouds.",
        sources: [],
        addedByYou: true,
      },
    ]);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    expect(harness.runner.requestsFor("findSources").map((request) => request.context.ideas)).toEqual([
      [
        { id: "i6", title: "Snow", description: "Cold clouds drop snow." },
        { id: "i7", title: "Volcanoes", description: "Volcanoes make it rain." },
      ],
      [{ id: "i7", title: "Volcanic ash", description: "Ash from volcanoes seeds clouds." }],
    ]);
  });
});

describe("once Grill is past its Briefing", () => {
  it("locks the Key ideas and refuses a second accept with a rule error, before any Claude call", async () => {
    harness = await createTestApp();
    const id = await briefedSession(harness);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    const before = await readView(harness, id);

    const edit = await sendCommand(harness, id, {
      type: "updateBriefing",
      ideas: [{ id: "i1", title: "Sunshine", description: "Changed." }],
    });
    const accept = await sendCommand(harness, id, { type: "acceptBriefing" });

    expect(edit.status).toBe(409);
    expect(await edit.json()).toEqual({ error: "The key ideas are locked: Grill has gone past its Briefing." });
    expect(accept.status).toBe(409);
    expect(await accept.json()).toEqual({ error: "Grill has already gone past its Briefing." });
    expect(await readView(harness, id)).toEqual(before);
    expect(harness.runner.requestsFor("buildRound")).toHaveLength(1);
  });
});
