import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, gatedReply, postSession, readView, sendCommand, setLanguage, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

// A Session at Grill's Briefing (fake Claude writes it), with Directions given on the form.
async function atBriefing(app: TestApp): Promise<string> {
  await postSession(app, { name: "Water cycle", directions: "Focus on rain.", files: [water] });
  await app.whenIdle("Water cycle");
  return "Water cycle";
}

describe("editing the Directions", () => {
  it("saves the trimmed text on the Session, remembered after a restart", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    const response = await sendCommand(harness, id, { type: "setDirections", directions: "  Focus on rivers.  " });

    expect(response.status).toBe(200);
    expect((await response.json()).session.directions).toBe("Focus on rivers.");
    harness.restart();
    expect((await readView(harness, id)).session.directions).toBe("Focus on rivers.");
  });

  it.each([
    ["en", "Keep the Directions to 2000 characters or fewer."],
    ["zh", "学习方向不能超过 2000 个字符。"],
  ] as const)("refuses text over 2000 characters with a rule error, in %s", async (language, error) => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    await setLanguage(harness, language);
    const before = await readView(harness, id);

    const response = await sendCommand(harness, id, { type: "setDirections", directions: "x".repeat(2001) });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
    expect(await readView(harness, id)).toEqual(before);
    const fits = await sendCommand(harness, id, { type: "setDirections", directions: ` ${"x".repeat(2000)} ` });
    expect(fits.status).toBe(200);
  });

  it("saves the form's Directions trimmed, so sending them again as typed changes nothing", async () => {
    harness = await createTestApp();
    const typed = "  Focus on rain.\n";
    await postSession(harness, { name: "Water cycle", directions: typed, files: [water] });
    await harness.whenIdle("Water cycle");
    const before = await readView(harness, "Water cycle");
    expect(before.session.directions).toBe("Focus on rain.");

    const response = await sendCommand(harness, "Water cycle", { type: "setDirections", directions: typed });

    expect(response.status).toBe(200);
    const after = await readView(harness, "Water cycle");
    expect(after.session.directions).toBe("Focus on rain.");
    expect(after.session.directionsChangedAt).toBeUndefined();
    expect(after).toEqual(before);
  });

  it("holds the new-Session form to the same limit", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");

    const response = await postSession(harness, { name: "Water cycle", directions: "x".repeat(2001), files: [water] });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "学习方向不能超过 2000 个字符。" });
    expect((await (await harness.request("/api/sessions")).json()).sessions).toEqual([]);
  });

  it("waits behind the running Claude call, which keeps the Directions it started with", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    const gate = gatedReply({ hint: "Think of what the sun does." });
    harness.setReply("hint", gate.reply);

    const hinting = sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    await gate.reached;
    const editing = sendCommand(harness, id, { type: "setDirections", directions: "Focus on rivers." });
    const whileHinting = await readView(harness, id);
    expect(whileHinting.session.directions).toBe("Focus on rain.");
    expect(whileHinting.busy).not.toBeNull();
    gate.release();
    expect((await hinting).status).toBe(200);
    const edited = await editing;
    expect(edited.status).toBe(200);
    expect((await edited.json()).session.directions).toBe("Focus on rivers.");
  });
});

const changedLine = "The learner changed their Directions; follow these from now on: Focus on rivers.";

// Both Modes under way, each in its own Claude conversation: Grill at Round 1, Learn at its first Lesson.
async function inBothModes(app: TestApp): Promise<string> {
  const id = await atBriefing(app);
  await sendCommand(app, id, { type: "acceptBriefing" });
  await sendCommand(app, id, { type: "learnStart" });
  await sendCommand(app, id, { type: "learnAcceptBriefing" });
  return id;
}

// Each Claude call from the `from`th on: its Mode, step and conversation, and whether it says the Directions changed.
const callsFrom = (app: TestApp, from: number) =>
  app.runner.requests.slice(from).map(({ mode, step, sdkSessionId, prompt }) => ({
    mode,
    step,
    sdkSessionId,
    told: prompt.includes("changed their Directions"),
  }));

describe("what Claude writes after the Directions change", () => {
  it("tells each Mode's conversation once, on its next call, and the next Lesson carries them", async () => {
    harness = await createTestApp();
    const id = await inBothModes(harness);
    const before = harness.runner.requests.length;

    await sendCommand(harness, id, { type: "setDirections", directions: "Focus on rivers." });
    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });
    await sendCommand(harness, id, { type: "sideQuestion", question: "What are clouds?" });
    await sendCommand(harness, id, { type: "openLesson", ideaId: "i2" });
    await sendCommand(harness, id, { type: "learnSideQuestion", question: "What are rivers?" });

    expect(callsFrom(harness, 0).filter(({ told }) => told)).toHaveLength(2);
    expect(callsFrom(harness, before)).toEqual([
      { mode: "grill", step: "hint", sdkSessionId: "scripted-conversation-1", told: true },
      { mode: "grill", step: "sideQuestion", sdkSessionId: "scripted-conversation-1", told: false },
      { mode: "learn", step: "lesson", sdkSessionId: "scripted-conversation-2", told: true },
      { mode: "learn", step: "sideQuestion", sdkSessionId: "scripted-conversation-2", told: false },
    ]);
    expect(harness.runner.requestsFor("hint")[0]?.prompt.split("\n")[0]).toBe(changedLine);
    expect(harness.runner.requestsFor("lesson")[1]?.prompt.split("\n").slice(0, 3)).toEqual([
      changedLine,
      "Step: lesson for key idea i2.",
      "Directions from the learner: Focus on rivers.",
    ]);
  });

  it("tells Grill on the next Round, and remembers after a restart that it has", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);

    await sendCommand(harness, id, { type: "setDirections", directions: "Focus on rivers." });
    harness.restart();
    await sendCommand(harness, id, { type: "acceptBriefing" });
    harness.restart();
    await sendCommand(harness, id, { type: "hint", questionId: "r1q1" });

    expect(harness.runner.requestsFor("buildRound")[0]?.prompt.split("\n").slice(0, 2)).toEqual([
      changedLine,
      "Step: round 1.",
    ]);
    expect(callsFrom(harness, 1).map(({ step, told }) => ({ step, told }))).toEqual([
      { step: "buildRound", told: true },
      { step: "hint", told: false },
    ]);
  });

  it("starts a conversation begun after the change on the new Directions, without the changed line", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    await sendCommand(harness, id, { type: "setDirections", directions: "Focus on rivers." });

    await sendCommand(harness, id, { type: "learnStart" });
    await sendCommand(harness, id, { type: "learnAcceptBriefing" });
    await sendCommand(harness, id, { type: "learnSideQuestion", question: "What are rivers?" });

    const [lesson] = harness.runner.requestsFor("lesson");
    expect(lesson?.sdkSessionId).toBeUndefined();
    expect(lesson?.prompt).toContain("Directions from the learner: Focus on rivers.");
    expect(callsFrom(harness, 1).map(({ mode, step, told }) => ({ mode, step, told }))).toEqual([
      { mode: "learn", step: "lesson", told: false },
      { mode: "learn", step: "sideQuestion", told: false },
    ]);
  });

  it("leaves the Briefing, Key ideas, Lessons and Rounds already written as they are", async () => {
    harness = await createTestApp();
    const id = await inBothModes(harness);
    const before = await readView(harness, id);

    await sendCommand(harness, id, { type: "setDirections", directions: "Focus on rivers." });
    await sendCommand(harness, id, { type: "openLesson", ideaId: "i2" });

    const after = await readView(harness, id);
    expect(after.session.briefing).toEqual(before.session.briefing);
    expect(after.session.ideas).toEqual(before.session.ideas);
    expect(after.grill.rounds).toEqual(before.grill.rounds);
    expect(after.learn.lessons[0]).toEqual(before.learn.lessons[0]);
    expect(after.learn.lessons).toHaveLength(2);
  });

  it("shows the current Directions in the Grill Summary file and a Copy's prefill, keeping the Summary written", async () => {
    harness = await createTestApp();
    const id = await atBriefing(harness);
    await sendCommand(harness, id, { type: "acceptBriefing" });
    await sendCommand(harness, id, { type: "writeSummary" });
    const summary = (await readView(harness, id)).grill.summary;

    await sendCommand(harness, id, { type: "setDirections", directions: "Focus on rivers." });

    const summaryFile = readFileSync(join(harness.folders.sessionsFolder, id, "grill", "summary.md"), "utf8");
    expect(summaryFile).toContain("\n## Directions\n\nFocus on rivers.\n");
    expect((await readView(harness, id)).grill.summary).toEqual(summary);
    const prefill = await (await harness.request(`/api/sessions/${encodeURIComponent(id)}/copy-prefill`)).json();
    expect(prefill.directions).toBe("Focus on rivers.");
  });
});
