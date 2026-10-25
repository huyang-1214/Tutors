import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

async function learning(app: TestApp, startWith: "grill" | "learn" = "learn"): Promise<void> {
  await postSession(app, { name: "Water cycle", files: [water], startWith });
  await app.whenIdle("Water cycle");
}

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

const answer = {
  answer: "Vapour is water as a gas.",
  location: { file: "water.pdf", page: 2 },
  isHint: false,
  newGlossaryTerms: [{ term: "Vapour", definition: "Water as a gas." }],
};

describe("Ask Claude in Learn", () => {
  it("is answered in full from the documents in Learn's conversation, and kept in Learn's list", async () => {
    harness = await createTestApp();
    await learning(harness);
    harness.setReply("sideQuestion", () => answer);

    await send(harness, { type: "learnSideQuestion", question: "  What is vapour?  " });

    const [request] = harness.runner.requestsFor("sideQuestion");
    expect(request).toMatchObject({
      mode: "learn",
      sdkSessionId: "scripted-conversation-1",
      context: { question: "What is vapour?", openQuestions: [] },
    });
    expect(request?.prompt).toBe(
      [
        "Step: side question.",
        "The learner asks: What is vapour?",
        "Answer from the documents in plain words, with the location you took it from, and set isHint to false.",
        "Glossary so far: Placeholder. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      ].join("\n"),
    );
    const view = await readView(harness, "Water cycle");
    expect(view.learn.sideQuestions).toEqual([
      {
        question: "What is vapour?",
        answer: "Vapour is water as a gas.",
        location: { file: "water.pdf", page: 2 },
        isHint: false,
      },
    ]);
    expect(view.session.glossary.map(({ term }: { term: string }) => term)).toEqual(["Placeholder", "Vapour"]);
  });

  it("leaves Grill's Side questions alone", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");
    await send(harness, { type: "learnStart" });

    await send(harness, { type: "learnSideQuestion", question: "What is vapour?" });

    const view = await readView(harness, "Water cycle");
    expect(view.grill.sideQuestions).toEqual([]);
    expect(view.learn.sideQuestions).toHaveLength(1);
    expect(harness.runner.requestsFor("sideQuestion")[0]?.prompt.startsWith("/teach Step: side question.")).toBe(true);
  });

  it("says Claude is being asked while it is", async () => {
    harness = await createTestApp();
    await learning(harness);
    const gate = gatedReply(answer);
    harness.setReply("sideQuestion", gate.reply);

    const sent = sendCommand(harness, "Water cycle", { type: "learnSideQuestion", question: "Why?" });
    await gate.reached;

    expect((await readView(harness, "Water cycle")).busy.message).toBe("Asking Claude…");
    gate.release();
    await sent;
  });

  it.each([
    ["a blank question", { type: "learnSideQuestion", question: "  " }, "Write a question first."],
    [
      "a Lesson that doesn't exist",
      { type: "learnSideQuestion", question: "Why?", lessonNumber: 4 },
      "There is no lesson 4.",
    ],
  ])("refuses %s, with no Claude call", async (_case, command, error) => {
    harness = await createTestApp();
    await learning(harness);

    const response = await send(harness, command);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(harness.runner.requestsFor("sideQuestion")).toHaveLength(0);
  });

  it("is refused before Learn starts", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");

    const response = await send(harness, { type: "learnSideQuestion", question: "Why?" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Learn hasn't started yet." });
  });

  it("says an answer again, simpler, in Learn's conversation", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnSideQuestion", question: "Why?" });
    harness.setReply("simplify", () => ({ simpler: "Plainly put." }));

    await send(harness, { type: "learnSimplify", target: { kind: "sideAnswer", sideQuestionIndex: 0 } });

    expect((await readView(harness, "Water cycle")).learn.sideQuestions[0].simpler).toBe("Plainly put.");
    expect(harness.runner.requestsFor("simplify")[0]).toMatchObject({
      mode: "learn",
      sdkSessionId: "scripted-conversation-1",
    });
  });
});

describe("Clear in Learn", () => {
  it("empties Learn's list and keeps the conversation", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnSideQuestion", question: "Why?" });

    await send(harness, { type: "learnClearSideQuestions" });

    const learn = (await readView(harness, "Water cycle")).learn;
    expect(learn.sideQuestions).toEqual([]);
    expect(learn.sdkSessionId).toBe("scripted-conversation-1");
    const late = await send(harness, { type: "learnSimplify", target: { kind: "sideAnswer", sideQuestionIndex: 0 } });
    expect(await late.json()).toEqual({ error: "There is no such Side question." });
  });
});

describe("Compact in Learn", () => {
  it("compacts Learn's conversation with Learn's instructions and keeps the id it returns", async () => {
    harness = await createTestApp();
    await learning(harness);
    harness.setCompact(() => "compacted-learn");

    await send(harness, { type: "learnCompact" });

    expect(harness.runner.compactRequests).toEqual([
      expect.objectContaining({
        mode: "learn",
        sdkSessionId: "scripted-conversation-1",
        instructions: expect.stringMatching(/^# Learn & Grill: Learn\n/),
      }),
    ]);
    expect((await readView(harness, "Water cycle")).learn.sdkSessionId).toBe("compacted-learn");
  });

  it("says what it is doing while it does", async () => {
    harness = await createTestApp();
    await learning(harness);
    const gate = gatedReply(undefined);
    harness.setCompact(async () => {
      await gate.reply();
    });

    const sent = sendCommand(harness, "Water cycle", { type: "learnCompact" });
    await gate.reached;

    expect((await readView(harness, "Water cycle")).busy.message).toBe("Compacting Claude's memory of this Learn…");
    gate.release();
    await sent;
  });

  it("is refused while Learn has no Claude conversation", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");
    await send(harness, { type: "learnStart" });

    const response = await send(harness, { type: "learnCompact" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Learn has no Claude conversation to compact yet." });
    expect(harness.runner.compactRequests).toEqual([]);
  });
});
