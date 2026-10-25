import { existsSync } from "node:fs";
import { join } from "node:path";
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
const regenerateLine =
  "The learner asked for this lesson to be written again: the last version had mistakes. Write it afresh from the documents, checking every claim against the page it cites.";

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

// Learn on the first `count` Key ideas, with the first Lesson written.
async function learning(app: TestApp, count = 5): Promise<void> {
  await postSession(app, { name: "Water cycle", files: [water], startWith: "learn" });
  await app.whenIdle("Water cycle");
  if (count < 5) {
    const ideas = (await readView(app, "Water cycle")).session.ideas.slice(0, count);
    await send(app, { type: "updateBriefing", ideas });
  }
  await send(app, { type: "learnAcceptBriefing" });
}

async function answer(app: TestApp, lessonNumber: number): Promise<void> {
  await send(app, { type: "answerQuiz", lessonNumber, questionIndex: 0, chosenIndexes: [0] });
  await send(app, { type: "answerQuiz", lessonNumber, questionIndex: 1, chosenIndexes: [0, 1] });
}

describe("Regenerate lesson", () => {
  it("writes the Lesson afresh in a new conversation, following the Notes, and keeps its number and page", async () => {
    harness = await createTestApp();
    await learning(harness);
    await answer(harness, 1);
    await send(harness, { type: "addNote", text: "Slide 7 says 0.3." });
    harness.setReply("lesson", (request) => ({
      title: "Water rises, done right",
      whyItMatters: "Why it matters.",
      sections: [{ heading: "Heat", text: "Heat lifts water.", sources: [{ file: "water.pdf", page: 1 }] }],
      example: { text: "A sunny day." },
      recap: ["Heat lifts water.", "Vapour rises."],
      buildsOnIdeaIds: [],
      referenceEntries: [],
      quiz: [0, 1].map((index) => ({
        question: `Question ${index + request.context.lessonNumber}?`,
        kind: "single",
        choices: ["One choice here", "Two choice here", "Red choice here"],
        correctIndexes: [0],
        explanation: "Because.",
      })),
    }));
    const transcripts = claudeProjectsFolder(harness, "-sessions-Water-cycle");
    writeTranscripts(transcripts, ["scripted-conversation-1"]);
    const before = (await readView(harness, "Water cycle")).learn.lessons[0];

    await send(harness, { type: "regenerateLesson", lessonNumber: 1 });

    const request = harness.runner.requestsFor("lesson").at(-1);
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.context.lessonNumber).toBe(1);
    expect(request?.prompt.startsWith("/teach Step: lesson for key idea i1.\n")).toBe(true);
    expect(request?.prompt).toContain("\nLessons done so far: (none).\n");
    expect(request?.prompt).toContain(
      [
        regenerateLine,
        "Notes from the learner (follow them; where a note contradicts the page you cite, say so instead of quietly picking one):",
        "- Slide 7 says 0.3.",
      ].join("\n"),
    );
    expect(request?.prompt).toContain("\n\nThis conversation continues an existing session.\n");
    const view = await readView(harness, "Water cycle");
    const [lesson] = view.learn.lessons;
    expect(lesson).toMatchObject({
      number: 1,
      kind: "idea",
      ideaIds: ["i1"],
      fileName: before.fileName,
      createdAt: before.createdAt,
    });
    expect(lesson.content.title).toBe("Water rises, done right");
    expect(lesson.quiz.every((question: { chosenIndexes?: number[] }) => question.chosenIndexes === undefined)).toBe(
      true,
    );
    expect(view.learn.sdkSessionId).toBe("scripted-conversation-2");
    expect(existsSync(join(transcripts, "scripted-conversation-1.jsonl"))).toBe(false);
    expect(
      await (await harness.request(`/api/sessions/Water%20cycle/learn/lessons/${before.fileName}`)).text(),
    ).toContain("Water rises, done right");
  });

  it("keeps the old Lesson and conversation when Claude fails, with Retry", async () => {
    harness = await createTestApp();
    await learning(harness);
    const before = (await readView(harness, "Water cycle")).learn;
    harness.setReply("lesson", () => ({ title: "Broken" }));

    await send(harness, { type: "regenerateLesson", lessonNumber: 1 });

    const view = await readView(harness, "Water cycle");
    expect(view.learn).toEqual(before);
    expect(view.error.command).toEqual({ type: "regenerateLesson", lessonNumber: 1 });
  });

  it("writes a Review lesson afresh too, and the idea Lessons it reset must be done again before Learn finishes", async () => {
    harness = await createTestApp();
    await learning(harness, 2);
    await send(harness, { type: "openLesson" });
    await answer(harness, 1);
    await answer(harness, 2);
    await send(harness, { type: "openReviewLesson" });

    await send(harness, { type: "regenerateLesson", lessonNumber: 3 });

    const review = harness.runner.requestsFor("reviewLesson").at(-1);
    expect(review?.sdkSessionId).toBeUndefined();
    expect(review?.prompt.startsWith("/teach Step: review lesson 1 of 1.\n")).toBe(true);
    expect(review?.prompt).toContain(regenerateLine);

    // An idea Lesson written again is no longer done: the Review lesson still takes answers, but Learn isn't finished.
    await send(harness, { type: "regenerateLesson", lessonNumber: 1 });
    await answer(harness, 3);
    expect((await readView(harness, "Water cycle")).learn.stage).toBe("active");
    await answer(harness, 1);
    expect((await readView(harness, "Water cycle")).learn.stage).toBe("finished");
  });

  it.each([["a Lesson that doesn't exist", { type: "regenerateLesson", lessonNumber: 9 }, "There is no lesson 9."]])(
    "refuses %s, with no Claude call",
    async (_case, command, error) => {
      harness = await createTestApp();
      await learning(harness);
      const asked = harness.runner.requests.length;

      const response = await send(harness, command);

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error });
      expect(harness.runner.requests).toHaveLength(asked);
    },
  );

  it("is refused once Learn has finished", async () => {
    harness = await createTestApp();
    await learning(harness, 1);
    await answer(harness, 1);

    const response = await send(harness, { type: "regenerateLesson", lessonNumber: 1 });

    expect(await response.json()).toEqual({ error: "Lessons can be written again only while Learn is going." });
  });
});
