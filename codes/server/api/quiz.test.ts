import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, readView, sendCommand, setQuizLength, type TestApp } from "./testApp";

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

const answer = (lessonNumber: number, questionIndex: number, chosenIndexes: number[]) => ({
  type: "answerQuiz",
  lessonNumber,
  questionIndex,
  chosenIndexes,
});

describe("answering the Quiz", () => {
  it("keeps the answer with no Claude call, and the next answer replaces it", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnAcceptBriefing" });
    const asked = harness.runner.requests.length;

    await send(harness, answer(1, 1, [2]));
    await send(harness, answer(1, 1, [0, 1]));

    expect(harness.runner.requests).toHaveLength(asked);
    const [lesson] = (await readView(harness, "Water cycle")).learn.lessons;
    expect(lesson.quiz[1].chosenIndexes).toEqual([0, 1]);
    expect(lesson.quiz[0].chosenIndexes).toBeUndefined();
  });

  it("counts a Lesson done on the home once every question has an answer", async () => {
    harness = await createTestApp();
    await learning(harness);
    await setQuizLength(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    const lessonsDone = async () =>
      (await (await harness!.request("/api/sessions")).json()).sessions[0].lessonsDoneCount;

    await send(harness, answer(1, 0, [0]));
    expect(await lessonsDone()).toBe(0);
    await send(harness, answer(1, 1, [0, 1]));
    expect(await lessonsDone()).toBe(1);
  });

  it("never changes Grill's Statuses", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");
    await send(harness, { type: "acceptBriefing" });
    await send(harness, { type: "learnStart" });
    await send(harness, { type: "learnAcceptBriefing" });
    const grillBefore = (await readView(harness, "Water cycle")).grill;

    await send(harness, answer(1, 0, [0]));
    await send(harness, answer(1, 1, [0, 1]));

    expect((await readView(harness, "Water cycle")).grill).toEqual(grillBefore);
  });

  it("finishes Learn on a Session with a single Key idea once its Lesson is done, then keeps the answers", async () => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, {
      type: "updateBriefing",
      ideas: [{ id: "i1", title: "Placeholder idea 1", description: "" }],
    });
    await setQuizLength(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });

    await send(harness, answer(1, 0, [0]));
    expect((await readView(harness, "Water cycle")).learn.stage).toBe("active");
    await send(harness, answer(1, 1, [0, 1]));
    expect((await readView(harness, "Water cycle")).learn.stage).toBe("finished");

    const late = await send(harness, answer(1, 0, [1]));
    expect(late.status).toBe(409);
    expect(await late.json()).toEqual({ error: "The quizzes can be answered only while Learn is going." });
  });

  it.each([
    ["a lesson that doesn't exist", answer(7, 0, [0]), "There is no lesson 7."],
    ["two choices on a single question", answer(1, 0, [0, 1]), "Pick one choice."],
  ])("refuses %s", async (_case, command, error) => {
    harness = await createTestApp();
    await learning(harness);
    await send(harness, { type: "learnAcceptBriefing" });

    const response = await send(harness, command);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error });
  });

  it("is refused before Learn starts", async () => {
    harness = await createTestApp();
    await learning(harness, "grill");

    const response = await send(harness, answer(1, 0, [0]));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Learn hasn't started yet." });
  });
});
