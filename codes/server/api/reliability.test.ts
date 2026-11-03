import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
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
// A grade short of correct without the quote that settles it: rejected every time.
const unquotedGrade = { verdicts: [{ ideaId: "i1", verdict: "wrong" }], feedback: "Not quite." };
const quotedGrade = { ...unquotedGrade, quote };

// Round 1 with r1q1's grade rejected twice, so the page shows the error with Retry.
async function withFailedGrade(app: TestApp): Promise<string> {
  const id = await inRoundOne(app);
  app.setReply("grade", () => unquotedGrade);
  await sendCommand(app, id, { type: "answer", questionId: "r1q1", answer: "Rain." });
  return id;
}

const failedGrade = {
  command: { type: "answer", questionId: "r1q1", answer: "Rain." },
  message:
    "Claude's grade reply was invalid twice: quote the passage that settles it, with its location: the answer is short of correct.",
};

describe("a shown error", () => {
  it.each([
    ["a model switch", { type: "setModel", model: "claude-sonnet-5-5" }],
    ["a rename", { type: "renameSession", title: "Rain and rivers" }],
    ["a glossary edit", { type: "editGlossaryTerm", term: "Vapour", newTerm: "Vapour", definition: "Water as gas." }],
    ["a glossary term deleted", { type: "deleteGlossaryTerm", term: "Vapour" }],
  ])("stays with its Retry through %s, which calls no Claude", async (_case, command) => {
    harness = await createTestApp();
    const id = await withFailedGrade(harness);

    const view = await (await sendCommand(harness, id, command)).json();

    expect(view.error).toEqual(failedGrade);
    expect((await readView(harness, id)).error).toEqual(failedGrade);
  });

  it("stays with its Retry through an edit of the Key ideas at the Briefing", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    harness.setReply("buildRound", () => ({ questions: [{ number: 1, text: "Only one?" }] }));
    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");
    const failed = await (await sendCommand(harness, "Water cycle", { type: "acceptBriefing" })).json();
    const ideas = failed.session.ideas.map(({ id, title, description }: Record<string, string>) => ({
      id,
      title,
      description,
    }));

    const edited = await (
      await sendCommand(harness, "Water cycle", { type: "updateBriefing", ideas: ideas.slice(0, 4) })
    ).json();

    expect(failed.error).toEqual({
      command: { type: "acceptBriefing" },
      message: "Claude's buildRound reply was invalid twice: number the questions 1 to 5, once each (got 1).",
    });
    expect(edited.session.ideas).toHaveLength(4);
    expect(edited.error).toEqual(failed.error);
  });

  it("stays with its Retry when a command that calls no Claude fails, which is answered as a server error", async () => {
    harness = await createTestApp();
    const id = await withFailedGrade(harness);
    // A folder where the glossary file goes: the model switch can't save it.
    const glossaryFile = join(harness.folders.sessionsFolder, "Water cycle", "GLOSSARY.md");
    rmSync(glossaryFile);
    mkdirSync(join(glossaryFile, "in the way"), { recursive: true });

    const response = await sendCommand(harness, id, { type: "setModel", model: "claude-sonnet-5-5" });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Something went wrong on the server." });
    expect((await readView(harness, id)).error).toEqual(failedGrade);
  });

  it("is retried with the model switched to after it failed", async () => {
    harness = await createTestApp();
    const id = await withFailedGrade(harness);
    await sendCommand(harness, id, { type: "setModel", model: "claude-sonnet-5-5" });
    harness.setReply("grade", () => quotedGrade);

    const retried = await (await sendCommand(harness, id, failedGrade.command)).json();

    expect(retried.error).toBeNull();
    expect(retried.grill.rounds[0].questions[0].verdicts).toEqual([{ ideaId: "i1", verdict: "wrong" }]);
    expect(harness.runner.requestsFor("grade").map(({ model }) => model)).toEqual([
      "claude-opus-5-5",
      "claude-opus-5-5",
      "claude-sonnet-5-5",
    ]);
  });

  it.each([
    ["a Claude call that works", { type: "hint", questionId: "r1q2" }],
    ["Start over", { type: "startOver" }],
  ])("is replaced by %s", async (_case, command) => {
    harness = await createTestApp();
    const id = await withFailedGrade(harness);
    harness.setReply("hint", () => ({ hint: "Think of the sun." }));

    const view = await (await sendCommand(harness, id, command)).json();

    expect(view.error).toBeNull();
  });
});

describe("a Hint or explanation Claude gets wrong", () => {
  it("is asked for once more with the rejection appended, then shown", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const replies: unknown[] = [{ hint: "" }, { hint: "Think of the sun." }];
    harness.setReply("hint", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "hint", questionId: "r1q1" })).json();

    const [firstTry, retry] = harness.runner.requestsFor("hint");
    expect(retry?.sdkSessionId).toBe("scripted-conversation-1");
    expect(retry?.prompt.startsWith(`${firstTry?.prompt}\n\nYour previous reply was rejected: hint: `)).toBe(true);
    expect(retry?.prompt.endsWith("\nReply again with valid JSON for this step.")).toBe(true);
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[0].hints).toEqual(["Think of the sun."]);
  });

  it("shows a Hint invalid twice as an error whose Retry asks for the same Hint, nothing saved before", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("hint", () => ({ hint: "" }));

    const failed = await (await sendCommand(harness, id, { type: "hint", questionId: "r1q1" })).json();

    expect(harness.runner.requestsFor("hint")).toHaveLength(2);
    expect(failed.busy).toBeNull();
    expect(failed.error.command).toEqual({ type: "hint", questionId: "r1q1" });
    expect(failed.error.message).toMatch(/^Claude's hint reply was invalid twice: hint: /);
    expect(failed.grill.rounds[0].questions[0].hints).toEqual([]);

    harness.setReply("hint", () => ({ hint: "Think of the sun." }));
    const retried = await (await sendCommand(harness, id, failed.error.command)).json();

    expect(retried.error).toBeNull();
    expect(retried.grill.rounds[0].questions[0].hints).toEqual(["Think of the sun."]);
    expect(harness.runner.requestsFor("hint")[2]?.context.hintNumber).toBe(1);
  });

  it("asks once more for an explanation without its quote", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const explanation = "The sun warms the sea into vapour.";
    const replies: unknown[] = [{ explanation }, { explanation, quote }];
    harness.setReply("explain", () => replies.shift());

    const view = await (await sendCommand(harness, id, { type: "giveUp", questionId: "r1q1" })).json();

    const [firstTry, retry] = harness.runner.requestsFor("explain");
    expect(retry?.prompt.startsWith(`${firstTry?.prompt}\n\nYour previous reply was rejected: quote: `)).toBe(true);
    expect(view.error).toBeNull();
    expect(view.grill.rounds[0].questions[0]).toMatchObject({ gaveUp: true, feedback: explanation, quote });
  });

  it("shows an explanation invalid twice as an error whose Retry gives up on the same Question, still open", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    harness.setReply("explain", () => ({ explanation: "The sun warms the sea into vapour." }));

    const failed = await (await sendCommand(harness, id, { type: "giveUp", questionId: "r1q1" })).json();

    expect(harness.runner.requestsFor("explain")).toHaveLength(2);
    expect(failed.error.command).toEqual({ type: "giveUp", questionId: "r1q1" });
    expect(failed.error.message).toMatch(/^Claude's explain reply was invalid twice: quote: /);
    expect(failed.grill.rounds[0].questions[0]).toMatchObject({ gaveUp: false });
    expect(failed.grill.rounds[0].questions[0]).not.toHaveProperty("verdicts");
    expect(failed.grill.ideaProgress[0]).toEqual({ ideaId: "i1", status: "unseen", level: 1 });

    harness.setReply("explain", () => ({ explanation: "The sun warms the sea into vapour.", quote }));
    const retried = await (await sendCommand(harness, id, failed.error.command)).json();

    expect(retried.error).toBeNull();
    expect(retried.grill.rounds[0].questions[0].verdicts).toEqual([{ ideaId: "i1", verdict: "gave-up" }]);
  });
});

describe("the Briefing reply", () => {
  const idea = (n: number) => ({
    title: `Idea ${n}`,
    description: `What idea ${n} says.`,
    sources: [{ file: "water.pdf", page: n }],
  });
  const ideas = (count: number) => Array.from({ length: count }, (_, index) => idea(index + 1));

  it.each([
    ["more than 12 Key ideas", { ...briefReply, ideas: ideas(13) }, "ideas: "],
    [
      "a Key idea without a source",
      { ...briefReply, ideas: [{ ...idea(1), sources: [] }, ...ideas(5).slice(1)] },
      "ideas.0.sources: ",
    ],
  ])("is asked for once more when it has %s", async (_case, rejected, problem) => {
    harness = await createTestApp();
    const replies: unknown[] = [rejected, { ...briefReply, ideas: ideas(12) }];
    harness.setReply("brief", () => replies.shift());

    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");

    const [firstTry, retry] = harness.runner.requestsFor("brief");
    expect(retry?.prompt.startsWith(`${firstTry?.prompt}\n\nYour previous reply was rejected: ${problem}`)).toBe(true);
    const view = await readView(harness, "Water cycle");
    expect(view.error).toBeNull();
    expect(view.session.ideas.map(({ id }: { id: string }) => id)).toEqual([
      "i1",
      "i2",
      "i3",
      "i4",
      "i5",
      "i6",
      "i7",
      "i8",
      "i9",
      "i10",
      "i11",
      "i12",
    ]);
  });
});

describe("a cancelled Claude call", () => {
  // That it leaves no error shows with Delete (deleteRestore.test.ts): after Start over nothing could tell, since Start
  // over replaces any shown error itself.
  it("is never retried when Start over cancels it", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    // Rejected if it ever got through, which would earn a retry.
    const gate = gatedReply(unquotedGrade);
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Rain." });
    await gate.reached;
    const startingOver = sendCommand(harness, id, { type: "startOver" });
    await gate.aborted;
    gate.release();

    expect((await grading).status).toBe(200);
    expect((await (await startingOver).json()).error).toBeNull();
    expect(harness.runner.requestsFor("grade")).toHaveLength(1);
  });

  it("is never retried when Delete cancels it", async () => {
    harness = await createTestApp();
    const id = await inRoundOne(harness);
    const gate = gatedReply(unquotedGrade);
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, id, { type: "answer", questionId: "r1q1", answer: "Rain." });
    await gate.reached;
    const deleted = await harness.request(`/api/sessions/${encodeURIComponent(id)}?deleteFolder=false`, {
      method: "DELETE",
    });
    gate.release();

    expect(deleted.status).toBe(204);
    expect((await grading).status).toBe(404);
    expect(harness.runner.requestsFor("grade")).toHaveLength(1);
  });
});
