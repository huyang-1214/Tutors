import { cpSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  claudeProjectsFolder,
  createTestApp,
  postSession,
  readView,
  sendCommand,
  writeTranscripts,
  type TestApp,
} from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: [1, 2, 3, 4, 5].map((n) => ({
    title: `Idea ${n}`,
    description: `What idea ${n} says.`,
    sources: [{ file: "water.pdf", page: n }],
  })),
  glossary: [],
};

const briefPrompt = [
  "Step: briefing.",
  "Directions from the learner: Focus on evaporation.",
  "Documents:",
  "- water.pdf: docs/water.pdf",
  "Read every document, then return:",
  "- summary: 3 to 6 sentences on what the documents are about and why they matter, for a newcomer, shaped by the directions.",
  "- ideas: 5 to 12 key ideas the learner must understand, most important first for the directions. Each has a title, a one-sentence description and at least one source location.",
  "- glossary: the documents' key terms, each with a plain-words definition and its location.",
].join("\n");

const freshContext = [
  "This conversation continues an existing session.",
  "Directions from the learner: Focus on evaporation.",
  "Documents:",
  "- water.pdf: docs/water.pdf",
  "Key ideas:",
  "- i1: Idea 1. What idea 1 says.",
  "- i2: Idea 2. What idea 2 says.",
  "- i3: Idea 3. What idea 3 says.",
  "- i4: Idea 4. What idea 4 says.",
  "- i5: Idea 5. What idea 5 says.",
].join("\n");

async function startedIn(app: TestApp, startWith: "grill" | "learn"): Promise<void> {
  app.setReply("brief", () => briefReply);
  await postSession(app, { name: "Water cycle", directions: "Focus on evaporation.", files: [water], startWith });
  await app.whenIdle("Water cycle");
}

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lists are checked field by field
async function homeItem(app: TestApp): Promise<any> {
  const home = await (await app.request("/api/sessions")).json();
  return home.sessions[0];
}

describe("starting with Learn", () => {
  it("writes the Briefing in Learn's own Claude conversation, its prompt starting with /teach", async () => {
    harness = await createTestApp();

    await startedIn(harness, "learn");

    const view = await readView(harness, "Water cycle");
    expect(view.session.briefing).toEqual({ summary: "Water moves between sea, sky and land." });
    expect(view.session.ideas.map(({ id }: { id: string }) => id)).toEqual(["i1", "i2", "i3", "i4", "i5"]);
    expect(view.learn).toEqual({
      stage: "briefing",
      sdkSessionId: "scripted-conversation-1",
      lessons: [],
      sideQuestions: [],
    });
    expect(view.grill).toBeNull();
    const [request] = harness.runner.requestsFor("brief");
    expect(request).toMatchObject({ mode: "learn", prompt: `/teach ${briefPrompt}` });
    expect(request?.sdkSessionId).toBeUndefined();
    // Guide §3.5's Learn instructions, verbatim.
    expect(request?.instructions).toMatch(
      /^# Learn & Grill: Learn\n\nYou are the teacher inside Learn & Grill's Learn mode, running the teach skill\./,
    );
    expect(request?.instructions).toContain("\n## Side questions\n\nAnswer from the documents in plain words");
  });

  it("lists the Session on the home with Learn's stage, and both Modes once Grill starts too", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");

    expect(await homeItem(harness)).toMatchObject({ stage: "briefing", learnStage: "briefing", modes: ["learn"] });

    await send(harness, { type: "start" });

    expect(await homeItem(harness)).toMatchObject({
      stage: "briefing",
      learnStage: "briefing",
      lessonsDoneCount: 0,
      modes: ["grill", "learn"],
    });
  });

  it("does nothing when Learn has started already", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");

    await send(harness, { type: "learnStart" });

    expect(harness.runner.requestsFor("brief")).toHaveLength(1);
    expect((await readView(harness, "Water cycle")).learn.sdkSessionId).toBe("scripted-conversation-1");
  });

  it("lets Grill open at Learn's Briefing with no Claude call; Grill's first call starts its own conversation", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");

    await send(harness, { type: "start" });

    const view = await readView(harness, "Water cycle");
    expect(view.grill).toEqual({ stage: "briefing", ideaProgress: [], rounds: [], sideQuestions: [] });
    expect(harness.runner.requests).toHaveLength(1);

    await send(harness, { type: "acceptBriefing" });

    const [round] = harness.runner.requestsFor("buildRound");
    expect(round).toMatchObject({ mode: "grill" });
    expect(round?.sdkSessionId).toBeUndefined();
    expect(round?.prompt.startsWith(`${freshContext}\nStep: round 1.`)).toBe(true);
    expect((await readView(harness, "Water cycle")).grill.sdkSessionId).toBe("scripted-conversation-2");
    // Learn's conversation is its own.
    expect((await readView(harness, "Water cycle")).learn.sdkSessionId).toBe("scripted-conversation-1");
  });
});

describe("Learn after Grill", () => {
  it("opens at Grill's Briefing with no Claude call", async () => {
    harness = await createTestApp();
    await startedIn(harness, "grill");

    await send(harness, { type: "learnStart" });

    const view = await readView(harness, "Water cycle");
    expect(view.learn).toEqual({ stage: "briefing", lessons: [], sideQuestions: [] });
    expect(harness.runner.requests).toHaveLength(1);
  });

  it("starts Learn's conversation on its first call with /teach first and the Session's context after it", async () => {
    harness = await createTestApp();
    await startedIn(harness, "grill");
    await send(harness, { type: "learnStart" });
    const ideas = (await readView(harness, "Water cycle")).session.ideas;
    await send(harness, {
      type: "updateBriefing",
      ideas: [...ideas, { title: "Rain shadows", description: "Mountains keep rain on one side." }],
    });

    await send(harness, { type: "learnAcceptBriefing" });

    const [sources] = harness.runner.requestsFor("findSources");
    expect(sources).toMatchObject({ mode: "learn", context: { ideas: [{ id: "i6", title: "Rain shadows" }] } });
    expect(sources?.sdkSessionId).toBeUndefined();
    expect(sources?.prompt).toBe(
      [
        "/teach Step: sources.",
        "The learner added these key ideas. For each, find where the documents support it.",
        "- i6: Rain shadows. Mountains keep rain on one side.",
        "Return every idea with its source locations; give an empty list when the documents don't cover it.",
        "",
        `${freshContext}\n- i6: Rain shadows. Mountains keep rain on one side.`,
      ].join("\n"),
    );
    const view = await readView(harness, "Water cycle");
    expect(view.learn).toMatchObject({ stage: "active", sdkSessionId: "scripted-conversation-2" });
    // The first Lesson continues the conversation the lookup started.
    expect(harness.runner.requestsFor("lesson")[0]?.sdkSessionId).toBe("scripted-conversation-2");
    expect(view.grill.sdkSessionId).toBe("scripted-conversation-1");
  });
});

describe("accepting Learn's Briefing", () => {
  it("holds Learn at its Briefing while an added idea isn't in the documents", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");
    const ideas = (await readView(harness, "Water cycle")).session.ideas;
    await send(harness, { type: "updateBriefing", ideas: [...ideas, { title: "Found nowhere", description: "" }] });

    await send(harness, { type: "learnAcceptBriefing" });

    const view = await readView(harness, "Water cycle");
    expect(view.learn.stage).toBe("briefing");
    expect(view.session.ideas.at(-1)).toMatchObject({ id: "i6", notInDocuments: true });
  });

  it("refuses a Key idea the Session doesn't have", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");

    const response = await send(harness, { type: "learnAcceptBriefing", ideaId: "i9" });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "There is no key idea i9." });
    expect((await readView(harness, "Water cycle")).learn.stage).toBe("briefing");
  });
});

describe("the shared Key ideas", () => {
  it("can be edited while Learn is at its Briefing and Grill hasn't started", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");

    const response = await send(harness, {
      type: "updateBriefing",
      ideas: [{ id: "i1", title: "Only one", description: "" }],
    });

    expect(response.status).toBe(200);
    expect((await readView(harness, "Water cycle")).session.ideas).toHaveLength(1);
  });

  it.each([
    ["Learn", { type: "learnAcceptBriefing" }],
    ["Grill", { type: "acceptBriefing" }],
  ])("lock once %s goes past its Briefing, for both Modes", async (mode, accept) => {
    harness = await createTestApp();
    await startedIn(harness, "learn");
    await send(harness, { type: "start" });
    await send(harness, accept);

    const response = await send(harness, {
      type: "updateBriefing",
      ideas: [{ id: "i1", title: "Only one", description: "" }],
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: `The key ideas are locked: ${mode} has gone past its Briefing.` });
  });
});

describe("Learn's Say that again, simpler on the Briefing", () => {
  it("runs in Learn's conversation and keeps the simpler summary on the shared Briefing", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");
    harness.setReply("simplify", () => ({ simpler: "Water goes round." }));

    await send(harness, { type: "learnSimplify", target: { kind: "briefing" } });

    const view = await readView(harness, "Water cycle");
    expect(view.session.briefing).toEqual({
      summary: "Water moves between sea, sky and land.",
      simplerSummary: "Water goes round.",
    });
    const [request] = harness.runner.requestsFor("simplify");
    expect(request).toMatchObject({ mode: "learn", sdkSessionId: "scripted-conversation-1" });
    expect(view.learn.sdkSessionId).toBe("scripted-conversation-1");
  });

  it("runs in a one-off conversation when Learn has none yet, so Learn's own still starts with /teach", async () => {
    harness = await createTestApp();
    await startedIn(harness, "grill");
    await send(harness, { type: "learnStart" });
    // The projects folder of `sessions\Water cycle`: Grill's conversation, and the one Simplify will be given.
    const transcripts = claudeProjectsFolder(harness, "-sessions-Water-cycle");
    writeTranscripts(transcripts, ["scripted-conversation-1", "scripted-conversation-2"]);

    await send(harness, { type: "learnSimplify", target: { kind: "briefing" } });

    const [request] = harness.runner.requestsFor("simplify");
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.prompt.startsWith("/wait-what Say this again in simpler words")).toBe(true);
    const view = await readView(harness, "Water cycle");
    expect(view.session.briefing.simplerSummary).toEqual(expect.any(String));
    expect(view.learn).toEqual({ stage: "briefing", lessons: [], sideQuestions: [] });
    expect(existsSync(join(transcripts, "scripted-conversation-2.jsonl"))).toBe(false);
    expect(existsSync(join(transcripts, "scripted-conversation-1.jsonl"))).toBe(true);
  });

  it("is refused before Learn starts", async () => {
    harness = await createTestApp();
    await startedIn(harness, "grill");

    const response = await send(harness, { type: "learnSimplify", target: { kind: "briefing" } });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Learn hasn't started yet." });
  });
});

describe("restoring a Session from another folder", () => {
  it("drops Learn's conversation id too, so Learn continues in a fresh conversation", async () => {
    harness = await createTestApp();
    await startedIn(harness, "learn");
    const backup = join(dirname(harness.folders.sessionsFolder), "backup", "Media granularity");
    cpSync(join(harness.folders.sessionsFolder, "Water cycle"), backup, { recursive: true });

    const response = await harness.request("/api/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ externalFolder: backup }),
    });

    expect(response.status).toBe(200);
    expect((await response.json()).learn).toEqual({ stage: "briefing", lessons: [], sideQuestions: [] });
  });
});
