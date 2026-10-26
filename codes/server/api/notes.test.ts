import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, readView, sendCommand, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

async function learning(app: TestApp): Promise<void> {
  await postSession(app, { name: "Water cycle", files: [water], startWith: "learn" });
  await app.whenIdle("Water cycle");
  await send(app, { type: "learnAcceptBriefing" });
}

const notesHeading =
  "Notes from the learner (follow them; where a note contradicts the page you cite, say so instead of quietly picking one):";

describe("Notes for Claude", () => {
  it("are added, numbered n1, n2…, edited and deleted, with no Claude call", async () => {
    harness = await createTestApp();
    await learning(harness);
    const asked = harness.runner.requests.length;

    await send(harness, { type: "addNote", text: "  Slide 7 says 0.3, not 0.5.  " });
    await send(harness, { type: "addNote", text: "Use plain words.", ideaId: "i2" });
    await send(harness, { type: "editNote", noteId: "n1", text: "Slide 7 says 0.3.", ideaId: "i1" });
    await send(harness, { type: "editNote", noteId: "n2", text: "Use very plain words." });

    const notes = (await readView(harness, "Water cycle")).session.notes;
    expect(notes).toEqual([
      { id: "n1", text: "Slide 7 says 0.3.", ideaId: "i1", createdAt: expect.any(String) },
      { id: "n2", text: "Use very plain words.", createdAt: expect.any(String) },
    ]);

    await send(harness, { type: "deleteNote", noteId: "n1" });
    await send(harness, { type: "addNote", text: "Another." });

    expect((await readView(harness, "Water cycle")).session.notes.map(({ id }: { id: string }) => id)).toEqual([
      "n2",
      "n3",
    ]);
    expect(harness.runner.requests).toHaveLength(asked);
  });

  it.each([
    ["a blank note", { type: "addNote", text: "  " }, "Write the note first."],
    ["a note too long", { type: "addNote", text: "x".repeat(2001) }, "Keep the note to 2000 characters or fewer."],
    ["a Key idea the Session doesn't have", { type: "addNote", text: "A.", ideaId: "i9" }, "There is no key idea i9."],
    ["a note that doesn't exist", { type: "deleteNote", noteId: "n4" }, "There is no note n4."],
  ])("refuse %s", async (_case, command, error) => {
    harness = await createTestApp();
    await learning(harness);

    const response = await send(harness, command);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
  });

  it("are followed in later Lessons: the unpinned ones, and those pinned to the Lesson's idea", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "addNote", text: "Slide 7 says\n0.3." });
    await send(harness, { type: "addNote", text: "Explain with rivers.", ideaId: "i2" });
    await send(harness, { type: "addNote", text: "Skip the maths.", ideaId: "i3" });

    await send(harness, { type: "openLesson", ideaId: "i2" });

    const prompt = harness.runner.requestsFor("lesson").at(-1)?.prompt;
    expect(prompt).toContain(
      [
        "Give each visual a summary (one sentence of at most 40 words on what it shows) and its sources.",
        notesHeading,
        "- Slide 7 says 0.3.",
        "- (on i2) Explain with rivers.",
        "Glossary so far:",
      ].join("\n"),
    );
    expect(prompt).not.toContain("Skip the maths.");
    // The first Lesson came before any note: no notes heading at all.
    expect(harness.runner.requestsFor("lesson")[0]?.prompt).not.toContain(notesHeading);
  });

  it("are followed in Side questions: the unpinned ones, and those pinned to the open Lesson's idea", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "addNote", text: "Say it plainly." });
    await send(harness, { type: "addNote", text: "About idea 1.", ideaId: "i1" });
    await send(harness, { type: "addNote", text: "About idea 2.", ideaId: "i2" });

    await send(harness, { type: "learnSideQuestion", question: "Why?", lessonNumber: 1 });
    await send(harness, { type: "learnSideQuestion", question: "And?" });

    const [inLesson, outside] = harness.runner.requestsFor("sideQuestion");
    expect(inLesson?.prompt).toContain([notesHeading, "- Say it plainly.", "- (on i1) About idea 1."].join("\n"));
    expect(inLesson?.prompt).not.toContain("About idea 2.");
    expect(outside?.prompt).toContain([notesHeading, "- Say it plainly.", "Glossary so far:"].join("\n"));
  });

  it("are followed in Review lessons: those pinned to any idea the review covers", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water], startWith: "learn" });
    await harness.whenIdle("Water cycle");
    const ideas = (await readView(harness, "Water cycle")).session.ideas.slice(0, 2);
    await send(harness, { type: "updateBriefing", ideas });
    await send(harness, { type: "learnAcceptBriefing" });
    await send(harness, { type: "openLesson" });
    for (const number of [1, 2]) {
      await send(harness, { type: "answerQuiz", lessonNumber: number, questionIndex: 0, chosenIndexes: [0] });
      await send(harness, { type: "answerQuiz", lessonNumber: number, questionIndex: 1, chosenIndexes: [0, 1] });
    }
    await send(harness, { type: "addNote", text: "Link them by the sun.", ideaId: "i2" });

    await send(harness, { type: "openReviewLesson" });

    expect(harness.runner.requestsFor("reviewLesson")[0]?.prompt).toContain(
      [notesHeading, "- (on i2) Link them by the sun.", "Glossary so far:"].join("\n"),
    );
  });

  it("stay when Learn starts over", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "addNote", text: "Keep me." });

    await send(harness, { type: "learnStartOver" });

    expect((await readView(harness, "Water cycle")).session.notes).toHaveLength(1);
  });
});
