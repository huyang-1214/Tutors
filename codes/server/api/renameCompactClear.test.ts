import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, sendCommand, setLanguage, type TestApp } from "./testApp";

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

// A Session at its Briefing, in Grill's first Claude conversation.
async function atBriefing(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  await postSession(app, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

describe("renaming a Session", () => {
  it("changes the shown title only: the id and folder keep their name", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    const response = await sendCommand(harness, id, { type: "renameSession", title: "  The water cycle, again  " });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.session).toMatchObject({ id: "Water cycle", title: "The water cycle, again" });
    harness.restart();
    expect((await readView(harness, id)).session.title).toBe("The water cycle, again");
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual(["Water cycle"]);
    const home = await (await harness.request("/api/sessions")).json();
    expect(home.sessions).toMatchObject([{ id: "Water cycle", title: "The water cycle, again" }]);
    expect(harness.runner.requests).toHaveLength(1);
  });

  it.each([
    ["a blank title", "   ", "Give the Session a name."],
    ["a title over 60 characters", "x".repeat(61), "Keep the name to 60 characters or fewer."],
  ])("refuses %s with a rule error", async (_, title, error) => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "renameSession", title });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(await readView(harness, id)).toEqual(before);
  });

  it.each([
    ["a blank title", "   ", "给会话起个名字。"],
    ["a title over 60 characters", "x".repeat(61), "名字不能超过 60 个字符。"],
  ])("refuses %s in Chinese with 中文", async (_, title, error) => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    await setLanguage(harness, "zh");

    const response = await sendCommand(harness, id, { type: "renameSession", title });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
  });

  it("allows characters a folder name can't hold, since only the title changes", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    const view = await (await sendCommand(harness, id, { type: "renameSession", title: "Water: where? CON" })).json();

    expect(view.session.title).toBe("Water: where? CON");
  });
});

describe("compacting Grill's Claude conversation", () => {
  it("runs /compact on Grill's conversation and keeps the id it comes back with", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    harness.setCompact(() => "compacted-conversation");

    const response = await sendCommand(harness, id, { type: "compact" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.error).toBeNull();
    expect(view.grill.sdkSessionId).toBe("compacted-conversation");
    expect(harness.runner.compactRequests).toEqual([
      {
        mode: "grill",
        sessionFolder: join(harness.folders.sessionsFolder, "Water cycle"),
        model: "claude-opus-5-5",
        language: "en",
        sdkSessionId: "scripted-conversation-1",
        instructions: expect.stringMatching(/^# Learn & Grill\n\nYou are the examiner/),
        effort: "high",
        // Start over (ticket 16) cancels a running Compact through it.
        signal: expect.any(AbortSignal),
      },
    ]);
    harness.setReply("sideQuestion", () => ({ answer: "Clouds are drops.", isHint: false }));
    await sendCommand(harness, id, { type: "sideQuestion", question: "What are clouds?" });
    expect(harness.runner.requestsFor("sideQuestion")[0]?.sdkSessionId).toBe("compacted-conversation");
  });

  it("refuses before Grill has a Claude conversation, without calling Claude", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => ({ summary: "" }));
    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");

    const response = await sendCommand(harness, "Water cycle", { type: "compact" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Grill has no Claude conversation to compact yet." });
    expect(harness.runner.compactRequests).toEqual([]);
  });

  it("says it is compacting while Claude works", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    const gate = gatedReply(undefined);
    harness.setCompact(async () => {
      await gate.reply();
    });

    const compacting = sendCommand(harness, id, { type: "compact" });
    await gate.reached;

    expect((await readView(harness, id)).busy).toEqual({
      command: { type: "compact" },
      message: "Compacting Claude's memory of this Grill…",
    });
    gate.release();
    expect((await (await compacting).json()).busy).toBeNull();
  });

  it("shows a failed compact with Retry and keeps the conversation it had", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    harness.setCompact(() => {
      throw new Error("Claude couldn't compact the conversation (error_during_execution)");
    });

    const view = await (await sendCommand(harness, id, { type: "compact" })).json();

    expect(view.error).toEqual({
      command: { type: "compact" },
      message: "Claude couldn't compact the conversation (error_during_execution)",
    });
    expect(view.grill.sdkSessionId).toBe("scripted-conversation-1");
  });
});

// A Session at its Briefing with two Side questions asked, "clouds" then "rain".
async function withSideQuestions(app: TestApp): Promise<string> {
  const id = await atBriefing(app);
  app.setReply("sideQuestion", (request) => ({ answer: `About ${request.context.question}`, isHint: false }));
  await sendCommand(app, id, { type: "sideQuestion", question: "clouds" });
  await sendCommand(app, id, { type: "sideQuestion", question: "rain" });
  return id;
}

describe("clearing the Side questions", () => {
  it("empties the panel without calling Claude, keeping Grill's Claude conversation", async () => {
    harness = await createTestApp();
    const id = await withSideQuestions(harness);
    const before = await readView(harness, id);
    const calls = harness.runner.requests.length;

    const response = await sendCommand(harness, id, { type: "clearSideQuestions" });

    expect(response.status).toBe(200);
    const view = await response.json();
    expect(view.grill).toEqual({ ...before.grill, sideQuestions: [] });
    expect(view.grill.sdkSessionId).toBe("scripted-conversation-1");
    expect(harness.runner.requests).toHaveLength(calls);
    expect(harness.runner.compactRequests).toEqual([]);
    harness.restart();
    expect((await readView(harness, id)).grill.sideQuestions).toEqual([]);
  });

  it("refuses a simplify sent for an answer that was cleared", async () => {
    harness = await createTestApp();
    const id = await withSideQuestions(harness);
    await sendCommand(harness, id, { type: "clearSideQuestions" });

    const response = await sendCommand(harness, id, {
      type: "simplify",
      target: { kind: "sideAnswer", sideQuestionIndex: 1 },
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "There is no such Side question." });
    expect(harness.runner.requestsFor("simplify")).toHaveLength(0);
  });

  it("waits for a simplify already under way, then clears its answer too", async () => {
    harness = await createTestApp();
    const id = await withSideQuestions(harness);
    const gate = gatedReply({ simpler: "Rain is water falling." });
    harness.setReply("simplify", gate.reply);

    const simplifying = sendCommand(harness, id, {
      type: "simplify",
      target: { kind: "sideAnswer", sideQuestionIndex: 1 },
    });
    await gate.reached;
    const clearing = sendCommand(harness, id, { type: "clearSideQuestions" });
    gate.release();

    expect((await (await simplifying).json()).grill.sideQuestions[1].simpler).toBe("Rain is water falling.");
    expect((await (await clearing).json()).grill.sideQuestions).toEqual([]);
  });

  it("leaves the Summary file too, which shows a new title as well", async () => {
    harness = await createTestApp();
    const id = await withSideQuestions(harness);
    harness.setReply("buildRound", (request) => ({
      questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number}?` })),
    }));
    await sendCommand(harness, id, { type: "acceptBriefing" });
    harness.setReply("summarize", () => ({
      overview: "A start.",
      takeaways: ["i1", "i2", "i3", "i4", "i5"].map((ideaId) => ({ ideaId, takeaway: "Remember it." })),
    }));
    await sendCommand(harness, id, { type: "writeSummary" });
    const summaryFile = join(harness.folders.sessionsFolder, "Water cycle", "grill", "summary.md");
    expect(readFileSync(summaryFile, "utf8")).toContain("## Side questions\n\n**🙋 clouds**\n\nAbout clouds");

    await sendCommand(harness, id, { type: "clearSideQuestions" });
    await sendCommand(harness, id, { type: "renameSession", title: "Rain and rivers" });

    const summary = readFileSync(summaryFile, "utf8");
    expect(summary).toMatch(/^# Rain and rivers · 📝 Summary so far\n/);
    expect(summary).toMatch(/\n## Side questions\n\nNone\.\n$/);
  });

  it("refuses before Grill has started", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => ({ summary: "" }));
    await postSession(harness, { name: "Water cycle", files: [{ name: "water.pdf", content: "%PDF-1.4 water" }] });
    await harness.whenIdle("Water cycle");

    const response = await sendCommand(harness, "Water cycle", { type: "clearSideQuestions" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Grill hasn't started yet." });
  });
});
