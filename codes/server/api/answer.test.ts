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

// A Session at Round 1: five Warm-up Questions, r1q1 to r1q5, one per Key idea i1 to i5.
async function inRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
  }));
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  await sendCommand(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

const quote = { text: "The sun heats the sea and water rises as vapour.", location: { file: "water.pdf", page: 1 } };

const verdictOn = (ideaId: string, verdict: string) => ({
  verdicts: [{ ideaId, verdict }],
  feedback: `Graded ${verdict}.`,
  ...(verdict === "correct" ? {} : { quote }),
});

describe("answering a Question", () => {
  it("grades the Answer at once and closes the Question with its Verdict, feedback and quote", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("grade", () => ({
      verdicts: [{ ideaId: "i1", verdict: "partial" }],
      feedback: "You named the sun, but not what happens to the water.",
      quote: { text: quote.text, location: { file: "docs/water.pdf", page: 1 } },
      newGlossaryTerms: [{ term: "Evaporate", definition: "Turn from liquid into gas." }],
    }));

    const response = await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "The sun." });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[0]).toEqual({
      id: "r1q1",
      text: "Question 1?",
      ideaIds: ["i1"],
      level: 1,
      hints: [],
      gaveUp: false,
      answer: "The sun.",
      verdicts: [{ ideaId: "i1", verdict: "partial" }],
      feedback: "You named the sun, but not what happens to the water.",
      quote,
    });
    expect(view.session.glossary.map(({ term }: { term: string }) => term)).toEqual(["Vapour", "Evaporate"]);
    expect(await readView(harness, id)).toEqual(view);

    const [request] = harness.runner.requestsFor("grade");
    expect(request).toMatchObject({ mode: "grill", sdkSessionId: "scripted-conversation-1" });
    expect(request?.context).toEqual({
      questionId: "r1q1",
      question: "Question 1?",
      level: 1,
      ideas: [{ id: "i1", title: "Evaporation", sources: [{ file: "water.pdf", page: 1 }] }],
      hints: [],
      answer: "The sun.",
    });
    expect(request?.prompt).toBe(
      [
        "Step: grading.",
        "Question (Warm-up, level 1): Question 1?",
        "It tests:",
        "- i1: Evaporation. The sun turns sea water into vapour.",
        "The learner's answer: The sun.",
        "Glossary so far: Vapour. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
        "Return a verdict for each tested idea, feedback, and a quote with its location when the answer is short of correct.",
      ].join("\n"),
    );
  });

  it("moves each idea's Level and Status as its Verdict says", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const verdicts: Record<string, string> = { r1q1: "correct", r1q2: "partial", r1q3: "wrong" };
    harness.setReply("grade", (request) =>
      verdictOn(request.context.ideas[0]!.id, verdicts[request.context.questionId]!),
    );

    for (const questionId of ["r1q1", "r1q2", "r1q3"]) {
      await sendCommand(harness, id, { type: "answer", questionId, answer: "An answer." });
    }

    const view = await readView(harness, id);
    expect(view.grill.ideaProgress).toEqual([
      { ideaId: "i1", status: "partial", level: 2 },
      { ideaId: "i2", status: "partial", level: 1 },
      { ideaId: "i3", status: "missed", level: 1 },
      { ideaId: "i4", status: "unseen", level: 1 },
      { ideaId: "i5", status: "unseen", level: 1 },
    ]);
    expect(view.grill.stage).toBe("active");
  });

  it("says it is grading while Claude works, keeping the Answer on the busy command", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const gate = gatedReply(verdictOn("i1", "correct"));
    harness.setReply("grade", gate.reply);

    const answering = sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Sun heats sea." });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "answer", questionId: "r1q1", answer: "Sun heats sea." },
      message: "Grading…",
    });
    gate.release();
    expect((await (await answering).json()).busy).toBeNull();
  });

  it("grades two Answers sent at once one after the other, in the order sent", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const first = gatedReply(verdictOn("i1", "correct"));
    harness.setReply("grade", (request) =>
      request.context.questionId === "r1q1" ? first.reply() : verdictOn("i2", "wrong"),
    );

    const answeringFirst = sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "First." });
    const answeringSecond = sendCommand(harness, id, { type: "answer", questionId: "r1q2", answer: "Second." });
    await first.reached;
    // The second waits in the queue while the first is graded.
    expect(harness.runner.requestsFor("grade").map((request) => request.context.questionId)).toEqual(["r1q1"]);
    first.release();
    await Promise.all([answeringFirst, answeringSecond]);

    expect(harness.runner.requestsFor("grade").map((request) => request.context.questionId)).toEqual(["r1q1", "r1q2"]);
    const view = await readView(harness, id);
    expect(view.grill.rounds[0].questions.slice(0, 2)).toMatchObject([
      { answer: "First.", verdicts: [{ ideaId: "i1", verdict: "correct" }] },
      { answer: "Second.", verdicts: [{ ideaId: "i2", verdict: "wrong" }] },
    ]);
    expect(view.grill.ideaProgress.slice(0, 2)).toEqual([
      { ideaId: "i1", status: "partial", level: 2 },
      { ideaId: "i2", status: "missed", level: 1 },
    ]);
  });
});

describe("the grade reply", () => {
  it.each([
    [
      "Verdicts for other ideas than the tested one",
      { verdicts: [{ ideaId: "i2", verdict: "correct" }], feedback: "Right." },
      "give one verdict for each of i1, and no other (got i2).",
    ],
    [
      "a Verdict short of correct without a quote",
      { verdicts: [{ ideaId: "i1", verdict: "wrong" }], feedback: "Not quite." },
      "quote the passage that settles it, with its location: the answer is short of correct.",
    ],
  ])("is asked for once more when it gives %s", async (_case, rejected, problem) => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const replies: unknown[] = [rejected, verdictOn("i1", "wrong")];
    harness.setReply("grade", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Hm." })).json();

    const [firstTry, retry] = harness.runner.requestsFor("grade");
    expect(retry?.prompt).toBe(
      `${firstTry?.prompt}\n\nYour previous reply was rejected: ${problem}\nReply again with valid JSON for this step.`,
    );
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[0].verdicts).toEqual([{ ideaId: "i1", verdict: "wrong" }]);
  });

  it("shows a reply rejected twice as an error whose Retry grades the same Answer, the Question still open", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("grade", () => ({ verdicts: [{ ideaId: "i1", verdict: "partial" }], feedback: "Nearly." }));

    const failed = await (
      await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Clouds." })
    ).json();

    expect(failed.error).toEqual({
      command: { type: "answer", questionId: "r1q1", answer: "Clouds." },
      message:
        "Claude's grade reply was invalid twice: quote the passage that settles it, with its location: the answer is short of correct.",
    });
    expect(failed.grill.rounds[0].questions[0]).not.toHaveProperty("verdicts");
    expect(failed.grill.ideaProgress[0]).toEqual({ ideaId: "i1", status: "unseen", level: 1 });

    harness.setReply("grade", () => verdictOn("i1", "partial"));
    const retried = await (await sendCommand(harness, id, failed.error.command)).json();

    expect(retried.error).toBeNull();
    expect(retried.grill.rounds[0].questions[0]).toMatchObject({
      answer: "Clouds.",
      verdicts: [{ verdict: "partial" }],
    });
  });
});

describe("an Answer the rules refuse", () => {
  it.each([
    ["a Question already answered", "r1q1", "Again."],
    ["an unknown Question", "r9q1", "Lost."],
    ["a blank Answer", "r1q2", "   "],
  ])("is refused for %s with a rule error, before any Claude call", async (_case, questionId, answer) => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("grade", () => verdictOn("i1", "correct"));
    await sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "First." });
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "answer", questionId, answer });

    expect(response.status).toBe(409);
    expect(harness.runner.requestsFor("grade")).toHaveLength(1);
    expect(await readView(harness, id)).toEqual(before);
  });
});
