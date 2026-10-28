import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, readView, sendCommand, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };
const notes = { name: "notes.txt", content: "Rain falls." };

const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: [1, 2, 3, 4, 5].map((n) => ({
    title: `Idea ${n}`,
    description: `What idea ${n} says.`,
    sources: [{ file: "water.pdf", page: n }],
  })),
  glossary: [{ term: "vapour", definition: "Water as a gas." }],
};

const lessonReply = {
  title: "Why water rises",
  whyItMatters: "The sun lifts water as vapour.",
  sections: [{ heading: "The sun", text: "Warm water turns into vapour.", sources: [{ file: "water.pdf", page: 2 }] }],
  example: { text: "A sunny day at the sea.", source: { file: "notes.txt" } },
  recap: ["The sun warms water.", "Vapour rises."],
  buildsOnIdeaIds: [],
  referenceEntries: [],
  quiz: [
    {
      question: "What lifts water?",
      kind: "single",
      choices: ["Heat from sun", "Wind across waves", "Cold air above"],
      correctIndexes: [0],
      explanation: "Heat makes vapour.",
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Sun warms sea", "Rain falls up", "Steam goes up"],
      correctIndexes: [0, 2],
      explanation: "Both happen.",
    },
  ],
};

const csp = "default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";
const sessionFolder = (app: TestApp) => join(app.folders.sessionsFolder, "Water cycle");
const pagePath = "learn/lessons/0001-why-water-rises.html";

async function withLesson(app: TestApp): Promise<void> {
  app.setReply("brief", () => briefReply);
  app.setReply("lesson", () => lessonReply);
  await postSession(app, { name: "Water cycle", files: [water, notes], startWith: "learn" });
  await app.whenIdle("Water cycle");
  await send(app, { type: "learnAcceptBriefing" });
}

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Water cycle", command);
  await app.whenIdle("Water cycle");
  return response;
}

const get = (app: TestApp, path: string) => app.request(`/api/sessions/Water%20cycle/${path}`);

describe("saved Lesson pages", () => {
  it("are written beside the Lesson, with the shared stylesheet", async () => {
    harness = await createTestApp();

    await withLesson(harness);

    const page = readFileSync(join(sessionFolder(harness), ...pagePath.split("/")), "utf8");
    expect(page).toContain("<h1>Why water rises</h1>");
    expect(page).toContain('<a href="../../docs/water.pdf#page=2">📄 water, p.2</a>');
    expect(existsSync(join(sessionFolder(harness), "learn", "assets", "lesson.css"))).toBe(true);
  });

  it("are served as pages that may run nothing, with their stylesheet", async () => {
    harness = await createTestApp();
    await withLesson(harness);

    const page = await get(harness, pagePath);
    const css = await get(harness, "learn/assets/lesson.css");

    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(page.headers.get("content-security-policy")).toBe(csp);
    expect(page.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await page.text()).toContain("<h1>Why water rises</h1>");
    expect(css.headers.get("content-type")).toBe("text/css; charset=utf-8");
    expect(css.headers.get("content-security-policy")).toBe(csp);
  });

  it.each([
    ["Learn's own record", "learn/learn.json"],
    ["a file outside learn/", "learn/..%2Fsession.json"],
    ["a file outside the Session", "learn/..%2F..%2F..%2Fsettings.json"],
    ["a page that doesn't exist", "learn/lessons/0009-nothing.html"],
  ])("never serve %s", async (_case, path) => {
    harness = await createTestApp();
    await withLesson(harness);

    expect((await get(harness, path)).status).toBe(404);
  });

  it("show a glossary edit, since they are rendered again with it", async () => {
    harness = await createTestApp();
    await withLesson(harness);

    await send(harness, {
      type: "editGlossaryTerm",
      term: "vapour",
      newTerm: "vapour",
      definition: "Invisible water gas.",
    });

    expect(await (await get(harness, pagePath)).text()).toContain(
      '<span class="glossary-tip" role="tooltip">Invisible water gas.</span>',
    );
  });

  it("follow the Text size on screen, while the saved stylesheet stays as written", async () => {
    harness = await createTestApp();
    await withLesson(harness);
    const saved = readFileSync(join(sessionFolder(harness), "learn", "assets", "lesson.css"), "utf8");
    expect(await (await get(harness, "learn/assets/lesson.css")).text()).toBe(saved);

    await harness.request("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ textSize: "large" }),
    });

    const served = await (await get(harness, "learn/assets/lesson.css")).text();
    expect(served.startsWith(saved)).toBe(true);
    expect(served.slice(saved.length)).toMatch(/@media screen \{[^]*font-size: 115%/);
    expect(readFileSync(join(sessionFolder(harness), "learn", "assets", "lesson.css"), "utf8")).toBe(saved);
  });

  it("aren't served for a removed Session", async () => {
    harness = await createTestApp();
    await withLesson(harness);
    await harness.request("/api/sessions/Water%20cycle?deleteFolder=false", { method: "DELETE" });

    expect((await get(harness, pagePath)).status).toBe(404);
  });
});

describe("the Key ideas sheet", () => {
  it("isn't there before the first Lesson, then is served like the Lesson pages", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    harness.setReply("lesson", () => lessonReply);
    await postSession(harness, { name: "Water cycle", files: [water, notes], startWith: "learn" });
    await harness.whenIdle("Water cycle");

    expect((await get(harness, "learn/reference/key-ideas.html")).status).toBe(404);

    await send(harness, { type: "learnAcceptBriefing" });

    const sheet = await get(harness, "learn/reference/key-ideas.html");
    expect(sheet.status).toBe(200);
    expect(sheet.headers.get("content-security-policy")).toBe(csp);
    expect(await sheet.text()).toContain('<a href="../lessons/0001-why-water-rises.html">Idea 1</a>');
  });
});

describe("Documents linked from saved pages", () => {
  it("are served as PDF or plain text, never sniffed into anything else", async () => {
    harness = await createTestApp();
    await withLesson(harness);

    const pdf = await get(harness, "docs/water.pdf");
    const text = await get(harness, "docs/notes.txt");

    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await pdf.text()).toBe("%PDF-1.4 water");
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it.each([
    ["a file outside docs/", "docs/..%2Fsession.json"],
    ["a file that doesn't exist", "docs/gone.pdf"],
  ])("never serve %s", async (_case, path) => {
    harness = await createTestApp();
    await withLesson(harness);

    expect((await get(harness, path)).status).toBe(404);
  });

  it("resolve from the page's own address", async () => {
    harness = await createTestApp();
    await withLesson(harness);

    const page = new URL(`http://localhost/api/sessions/Water%20cycle/${pagePath}`);
    const linked = new URL("../../docs/water.pdf#page=2", page);

    expect(linked.pathname).toBe("/api/sessions/Water%20cycle/docs/water.pdf");
    expect((await harness.request(linked.pathname)).status).toBe(200);
    expect((await readView(harness, "Water cycle")).learn.lessons[0].fileName).toBe("0001-why-water-rises.html");
  });
});
