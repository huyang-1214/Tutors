import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };
const notes = { name: "notes.txt", content: "Rain falls." };

const idea = (n: number, file = "water.pdf") => ({
  title: `Idea ${n}`,
  description: `What idea ${n} says.`,
  sources: [{ file, page: n }],
});
const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: [1, 2, 3, 4, 5].map((n) => idea(n)),
  glossary: [{ term: "Evaporation", definition: "Water turning into vapour.", source: { file: "water.pdf", page: 2 } }],
};

async function readView(app: TestApp, sessionId: string) {
  return (await app.request(`/api/sessions/${encodeURIComponent(sessionId)}`)).json();
}

function sendCommand(app: TestApp, sessionId: string, command: unknown) {
  return app.request(`/api/sessions/${encodeURIComponent(sessionId)}/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(command),
  });
}

// A reply the test releases when it chooses, to look at the Session while Claude is still working.
function gatedReply(reply: unknown) {
  let release = (): void => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  return { reply: async () => (await released, reply), release: () => release() };
}

describe("the Briefing", () => {
  it("is written by Claude after create, with ids i1… on the Key ideas, and saved with Grill at its Briefing", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);

    const created = await postSession(harness, {
      name: "Water cycle",
      directions: "Focus on evaporation.",
      model: "claude-sonnet-5-5",
      files: [water, notes],
    });
    await harness.whenIdle("Water cycle");

    expect(created.status).toBe(201);
    const view = await readView(harness, "Water cycle");
    expect(view.session.briefing).toEqual({ summary: "Water moves between sea, sky and land." });
    expect(view.session.ideas).toEqual([
      { id: "i1", title: "Idea 1", description: "What idea 1 says.", sources: [{ file: "water.pdf", page: 1 }] },
      { id: "i2", title: "Idea 2", description: "What idea 2 says.", sources: [{ file: "water.pdf", page: 2 }] },
      { id: "i3", title: "Idea 3", description: "What idea 3 says.", sources: [{ file: "water.pdf", page: 3 }] },
      { id: "i4", title: "Idea 4", description: "What idea 4 says.", sources: [{ file: "water.pdf", page: 4 }] },
      { id: "i5", title: "Idea 5", description: "What idea 5 says.", sources: [{ file: "water.pdf", page: 5 }] },
    ]);
    expect(view.session.glossary).toEqual(briefReply.glossary);
    expect(view.grill).toEqual({ stage: "briefing", sdkSessionId: "scripted-conversation-1" });
    expect(view.busy).toBeNull();
    expect(view.error).toBeNull();

    const folder = join(harness.folders.sessionsFolder, "Water cycle");
    expect(harness.runner.requestsFor("brief")).toHaveLength(1);
    const [request] = harness.runner.requestsFor("brief");
    expect(request).toMatchObject({
      mode: "grill",
      model: "claude-sonnet-5-5",
      sessionFolder: folder,
      context: { directions: "Focus on evaporation.", documents: [{ name: "water.pdf" }, { name: "notes.txt" }] },
    });
    expect(request?.sdkSessionId).toBeUndefined();
    expect(request?.prompt).toBe(
      [
        "Step: briefing.",
        "Directions from the learner: Focus on evaporation.",
        "Documents:",
        "- water.pdf: docs/water.pdf",
        "- notes.txt: docs/notes.txt",
        "Read every document, then return:",
        "- summary: 3 to 6 sentences on what the documents are about and why they matter, for a newcomer, shaped by the directions.",
        "- ideas: 5 to 12 key ideas the learner must understand, most important first for the directions. Each has a title, a one-sentence description and at least one source location.",
        "- glossary: the documents' key terms, each with a plain-words definition and its location.",
      ].join("\n"),
    );

    expect(JSON.parse(readFileSync(join(folder, "session.json"), "utf8"))).toEqual(view.session);
    expect(JSON.parse(readFileSync(join(folder, "grill", "grill.json"), "utf8"))).toEqual(view.grill);
    expect(readFileSync(join(folder, "GLOSSARY.md"), "utf8")).toBe(
      "# Session glossary\n\n**Evaporation**:\nWater turning into vapour.\n_Source_: water.pdf, page 2\n",
    );
  });

  it("appends the Grill instructions, copied verbatim from the guide, to Claude's system prompt", async () => {
    harness = await createTestApp();
    const guide = readFileSync(join(import.meta.dirname, "../../../guidance/03-CLAUDE-INTEGRATION.md"), "utf8");
    const section = guide.replaceAll("\r\n", "\n").split("## 3.4")[1] ?? "";
    const start = section.indexOf("```markdown\n") + "```markdown\n".length;
    const instructions = section.slice(start, section.indexOf("\n```", start));

    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    expect(instructions).toMatch(/^# Learn & Grill\n\nYou are the examiner/);
    expect(harness.runner.requestsFor("brief")[0]?.instructions).toBe(`${instructions}\n`);
  });

  it("asks for the documents' main ideas when no Directions were given", async () => {
    harness = await createTestApp();

    await postSession(harness, { name: "Water cycle", directions: "  ", files: [water] });
    await harness.whenIdle("Water cycle");

    expect(harness.runner.requestsFor("brief")[0]?.prompt.split("\n")[1]).toBe(
      "Directions from the learner: (none given: cover the documents' main ideas)",
    );
  });

  it("maps every cited file back to the Session's own Document name, and keeps one of each glossary term", async () => {
    harness = await createTestApp();
    const cited = ["docs/water.pdf", "docs\\WATER.PDF", "docs/extracted/notes.txt.md", "Notes.TXT", "water.pdf.pdf"];
    harness.setReply("brief", () => ({
      ...briefReply,
      ideas: cited.map((file, n) => idea(n + 1, file)),
      glossary: [
        { term: "Evaporation", definition: "First.", source: { file: "docs/extracted/water.pdf.md", page: 2 } },
        { term: " evaporation", definition: "Second." },
        { term: "Vapour", definition: "Water as a gas." },
      ],
    }));

    await postSession(harness, { name: "Water cycle", files: [water, notes] });
    await harness.whenIdle("Water cycle");

    const { session } = await readView(harness, "Water cycle");
    expect(session.ideas.map((i: { sources: { file: string }[] }) => i.sources[0]?.file)).toEqual([
      "water.pdf",
      "water.pdf",
      "notes.txt",
      "notes.txt",
      "water.pdf",
    ]);
    expect(session.glossary).toEqual([
      { term: "Evaporation", definition: "First.", source: { file: "water.pdf", page: 2 } },
      { term: "Vapour", definition: "Water as a gas." },
    ]);
    // One call: once mapped back, every location names a Document of the Session.
    expect(harness.runner.requestsFor("brief")).toHaveLength(1);
  });

  it("retries an invalid reply once in the same Claude conversation, with the rejection appended", async () => {
    harness = await createTestApp();
    const replies = [{ ...briefReply, ideas: briefReply.ideas.slice(0, 4) }, briefReply];
    harness.setReply("brief", () => replies.shift());

    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    const [first, retry] = harness.runner.requestsFor("brief");
    expect(retry?.sdkSessionId).toBe("scripted-conversation-1");
    expect(retry?.prompt.startsWith(`${first?.prompt}\n\nYour previous reply was rejected: ideas: `)).toBe(true);
    expect(retry?.prompt.endsWith("\nReply again with valid JSON for this step.")).toBe(true);
    const view = await readView(harness, "Water cycle");
    expect(view.session.ideas).toHaveLength(5);
    expect(view.grill).toEqual({ stage: "briefing", sdkSessionId: "scripted-conversation-1" });
    expect(view.error).toBeNull();
  });

  it("shows a reply invalid twice as an error whose Retry writes the Briefing", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => ({ summary: "No ideas." }));

    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    const failed = await readView(harness, "Water cycle");
    expect(harness.runner.requestsFor("brief")).toHaveLength(2);
    expect(failed.grill).toBeNull();
    expect(failed.busy).toBeNull();
    expect(failed.error.command).toEqual({ type: "start" });
    expect(failed.error.message).toMatch(/^Claude's brief reply was invalid twice: ideas: /);
    expect(failed.session.briefing).toBeUndefined();

    harness.setReply("brief", () => briefReply);
    const retried = await sendCommand(harness, "Water cycle", failed.error.command);

    expect(retried.status).toBe(200);
    const view = await retried.json();
    expect(view.error).toBeNull();
    expect(view.session.briefing).toEqual({ summary: briefReply.summary });
    expect(view.grill.stage).toBe("briefing");
  });

  it("shows a failed Claude call as an error without retrying it", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => {
      throw new Error("Claude ended without a result");
    });

    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    const view = await readView(harness, "Water cycle");
    expect(harness.runner.requestsFor("brief")).toHaveLength(1);
    expect(view.error).toEqual({ command: { type: "start" }, message: "Claude ended without a result" });
  });

  it("asks once more when a source names a file that isn't a Document, then accepts the reply", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => ({
      ...briefReply,
      ideas: [idea(1, "elsewhere.docx"), ...briefReply.ideas.slice(1)],
    }));

    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    const [, retry] = harness.runner.requestsFor("brief");
    expect(retry?.prompt).toContain("Your previous reply was rejected: elsewhere.docx");
    const view = await readView(harness, "Water cycle");
    expect(harness.runner.requestsFor("brief")).toHaveLength(2);
    expect(view.session.ideas[0].sources).toEqual([{ file: "elsewhere.docx", page: 1 }]);
    expect(view.error).toBeNull();
  });
});

describe("the Session command queue", () => {
  it("runs a Session's commands strictly in order: a second start waits, then finds Grill started", async () => {
    harness = await createTestApp();
    const gate = gatedReply(briefReply);
    harness.setReply("brief", gate.reply);

    await postSession(harness, { name: "Water cycle", files: [water] });
    // The same Session, named in other letter cases, shares the queue.
    const second = sendCommand(harness, "WATER CYCLE", { type: "start" });
    gate.release();

    expect((await (await second).json()).grill).toEqual({ stage: "briefing", sdkSessionId: "scripted-conversation-1" });
    expect(harness.runner.requestsFor("brief")).toHaveLength(1);
  });

  it.each([
    ["an unknown command", "Water cycle", JSON.stringify({ type: "explode" }), 400],
    ["a body that isn't JSON", "Water cycle", "{start", 400],
    ["a command for an unknown Session", "Nope", JSON.stringify({ type: "start" }), 404],
  ])("rejects %s", async (_case, sessionId, body, status) => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");

    const response = await harness.request(`/api/sessions/${sessionId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: status === 404 ? "Session not found." : "Invalid request." });
  });
});

describe("the Session events stream", () => {
  it("sends the current view, then every new one: busy reading the documents, then the Briefing", async () => {
    harness = await createTestApp();
    const gate = gatedReply(briefReply);
    harness.setReply("brief", gate.reply);
    await postSession(harness, { name: "Water cycle", files: [water] });

    const response = await harness.request("/api/sessions/Water%20cycle/events");
    expect(response.headers.get("content-type")).toMatch(/^text\/event-stream/);
    const events = readEvents(response);
    const first = await events.next();
    gate.release();
    const seen = [first];
    while (seen.at(-1)?.view.grill === null) seen.push(await events.next());
    await events.close();

    expect(first.type).toBe("view");
    expect(first.view.session.id).toBe("Water cycle");
    // The first view may already show Claude at work, so the busy state can arrive more than once.
    const busy = seen.filter((event) => event.view.busy !== null).map((event) => JSON.stringify(event.view.busy));
    expect([...new Set(busy)]).toEqual([JSON.stringify({ command: { type: "start" }, message: "Reading documents…" })]);
    expect(seen.at(-1)?.view).toMatchObject({ busy: null, error: null, grill: { stage: "briefing" } });
    expect(seen.at(-1)?.view.session.briefing).toEqual({ summary: briefReply.summary });
  });

  it("answers 404 for an unknown Session", async () => {
    harness = await createTestApp();

    expect((await harness.request("/api/sessions/Nope/events")).status).toBe(404);
  });
});

describe("a new Session", () => {
  it("has an empty glossary file from the start", async () => {
    harness = await createTestApp();
    harness.setReply("brief", gatedReply(briefReply).reply);

    await postSession(harness, { name: "Water cycle", files: [water] });

    const file = join(harness.folders.sessionsFolder, "Water cycle", "GLOSSARY.md");
    expect(readFileSync(file, "utf8")).toBe("# Session glossary\n\nNo terms yet.\n");
  });
});

// Reads server-sent events one at a time from a streamed response.
function readEvents(response: Response) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- events are checked field by field
    async next(): Promise<any> {
      while (!buffer.includes("\n\n")) {
        const { value, done } = await reader.read();
        if (done) throw new Error("The events stream ended.");
        buffer += value;
      }
      const end = buffer.indexOf("\n\n");
      const event = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = event
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice("data: ".length))
        .join("\n");
      return JSON.parse(data);
    },
    close: () => reader.cancel(),
  };
}
