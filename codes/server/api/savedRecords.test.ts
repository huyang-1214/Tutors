import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Mode, SessionCommand } from "../../shared/schemas";
import type { ClaudeStep } from "../claude/runner";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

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
  glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
};

// Each Mode's commands, and the Claude step its first call after the Briefing makes.
type ModeCase = {
  mode: Mode;
  other: Mode;
  start: SessionCommand;
  accept: SessionCommand;
  firstCall: ClaudeStep;
  sideQuestion: SessionCommand;
};
const modes: ModeCase[] = [
  {
    mode: "grill",
    other: "learn",
    start: { type: "start" },
    accept: { type: "acceptBriefing" },
    firstCall: "buildRound",
    sideQuestion: { type: "sideQuestion", question: "Why does the sea not run out?" },
  },
  {
    mode: "learn",
    other: "grill",
    start: { type: "learnStart" },
    accept: { type: "learnAcceptBriefing" },
    firstCall: "lesson",
    sideQuestion: { type: "learnSideQuestion", question: "Why does the sea not run out?" },
  },
];

const glossaryFile = (app: TestApp) => join(app.folders.sessionsFolder, "Water cycle", "GLOSSARY.md");

// A folder where the glossary file goes, as a file held open elsewhere would be: no save can write it.
function blockFiles(app: TestApp): void {
  rmSync(glossaryFile(app), { recursive: true, force: true });
  mkdirSync(join(glossaryFile(app), "in the way"), { recursive: true });
}

function unblockFiles(app: TestApp): void {
  rmSync(glossaryFile(app), { recursive: true, force: true });
}

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

// The Session started in `mode`, which wrote the Briefing in its conversation, scripted-conversation-1.
async function startedIn(app: TestApp, mode: Mode): Promise<void> {
  app.setReply("brief", () => briefReply);
  await postSession(app, { name: "Water cycle", files: [water], startWith: mode });
  await app.whenIdle("Water cycle");
}

// The Session started in the other Mode, then in `mode` with no Claude call yet, and an idea added at the Briefing:
// accepting it looks the idea up in a conversation of the Mode's own, scripted-conversation-2.
async function withAddedIdea(app: TestApp, which: ModeCase, title: string): Promise<void> {
  await startedIn(app, which.other);
  await send(app, which.start);
  const { ideas } = (await readView(app, "Water cycle")).session;
  await send(app, { type: "updateBriefing", ideas: [...ideas, { title, description: "Mountains keep rain off." }] });
}

const filesError = {
  command: { type: "writeFiles" },
  message: expect.stringMatching(
    /^Your work is saved, but the Session's files couldn't be updated: .+ Retry updates them\.$/,
  ),
};

describe.each(modes)("a save in $mode", (which) => {
  it("keeps the Briefing and the Mode's conversation when its files can't be written, and Retry only writes them", async () => {
    harness = await createTestApp();
    const gate = gatedReply(briefReply);
    harness.setReply("brief", gate.reply);
    await postSession(harness, { name: "Water cycle", files: [water], startWith: which.mode });
    await gate.reached;
    blockFiles(harness);
    gate.release();
    await harness.whenIdle("Water cycle");

    const failed = await readView(harness, "Water cycle");
    expect(failed.error).toEqual(filesError);
    expect(failed.session.briefing.summary).toBe(briefReply.summary);
    expect(failed[which.mode]).toMatchObject({ stage: "briefing", sdkSessionId: "scripted-conversation-1" });

    unblockFiles(harness);
    await send(harness, failed.error.command);

    expect((await readView(harness, "Water cycle")).error).toBeNull();
    expect(readFileSync(glossaryFile(harness), "utf8")).toContain("Vapour");
    expect(harness.runner.requests).toHaveLength(1);
  });

  it("keeps a Side answer whose files can't be written, and Retry writes them without asking Claude again", async () => {
    harness = await createTestApp();
    await startedIn(harness, which.mode);
    blockFiles(harness);

    await send(harness, which.sideQuestion);

    const failed = await readView(harness, "Water cycle");
    expect(failed.error).toEqual(filesError);
    expect(failed[which.mode].sideQuestions).toHaveLength(1);
    unblockFiles(harness);

    await send(harness, failed.error.command);

    const view = await readView(harness, "Water cycle");
    expect(view.error).toBeNull();
    expect(view[which.mode].sideQuestions).toHaveLength(1);
    expect(harness.runner.requestsFor("sideQuestion")).toHaveLength(1);
    expect(statSync(glossaryFile(harness)).isFile()).toBe(true);
  });

  it("keeps an added idea the Documents don't cover flagged at the Briefing, with the conversation the lookup started", async () => {
    harness = await createTestApp();
    await withAddedIdea(harness, which, "Found nowhere");

    await send(harness, which.accept);

    const view = await readView(harness, "Water cycle");
    expect(view.error).toBeNull();
    expect(view[which.mode]).toMatchObject({ stage: "briefing", sdkSessionId: "scripted-conversation-2" });
    expect(view[which.other].sdkSessionId).toBe("scripted-conversation-1");
    expect(view.session.ideas.at(-1)).toMatchObject({ id: "i6", notInDocuments: true });
    expect(harness.runner.requestsFor(which.firstCall)).toHaveLength(0);
  });

  it("keeps what a lookup found when its files can't be written, and Retry goes on in its conversation without looking again", async () => {
    harness = await createTestApp();
    await withAddedIdea(harness, which, "Rain shadows");
    const gate = gatedReply({ ideas: [{ ideaId: "i6", sources: [{ file: "water.pdf", page: 2 }] }] });
    harness.setReply("findSources", gate.reply);

    const accepting = sendCommand(harness, "Water cycle", which.accept);
    await gate.reached;
    blockFiles(harness);
    gate.release();
    await accepting;
    await harness.whenIdle("Water cycle");

    const failed = await readView(harness, "Water cycle");
    expect(failed.error).not.toBeNull();
    expect(failed.session.ideas.at(-1)).toMatchObject({ id: "i6", sources: [{ file: "water.pdf", page: 2 }] });
    expect(harness.runner.requestsFor(which.firstCall)).toHaveLength(0);
    unblockFiles(harness);

    await send(harness, failed.error.command);

    const view = await readView(harness, "Water cycle");
    expect(view.error).toBeNull();
    expect(view[which.mode].stage).toBe("active");
    expect(harness.runner.requestsFor("findSources")).toHaveLength(1);
    const [first] = harness.runner.requestsFor(which.firstCall);
    expect(first?.sdkSessionId).toBe("scripted-conversation-2");
    expect(existsSync(glossaryFile(harness)) && statSync(glossaryFile(harness)).isFile()).toBe(true);
  });
});
