import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp, postSession, setLanguage, type DroppedFile, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const notes: DroppedFile = { name: "notes.txt", content: "abc" };

describe("creating a Session", () => {
  it("creates the Session folder with copies of the Documents and the Session record", async () => {
    harness = await createTestApp();

    const response = await postSession(harness, {
      name: "Water cycle",
      directions: "Focus on evaporation.",
      model: "claude-sonnet-5-5",
      files: [notes, { name: "cycle.md", content: "# Cycle\nRain falls." }],
    });

    expect(response.status).toBe(201);
    const view = await response.json();
    expect(view.session).toMatchObject({
      id: "Water cycle",
      title: "Water cycle",
      directions: "Focus on evaporation.",
      model: "claude-sonnet-5-5",
      startedWith: "grill",
      notes: [],
      files: [
        {
          name: "notes.txt",
          type: "txt",
          path: "docs/notes.txt",
          sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        },
        { name: "cycle.md", type: "md", path: "docs/cycle.md" },
      ],
    });
    const folder = join(harness.folders.sessionsFolder, "Water cycle");
    expect(readFileSync(join(folder, "docs", "notes.txt"), "utf8")).toBe("abc");
    expect(readFileSync(join(folder, "docs", "cycle.md"), "utf8")).toBe("# Cycle\nRain falls.");
    expect(JSON.parse(readFileSync(join(folder, "session.json"), "utf8"))).toEqual(view.session);
  });

  it.each([
    ["", "Give the Session a name."],
    ["   ", "Give the Session a name."],
    ["x".repeat(61), "Keep the name to 60 characters or fewer."],
    ["Notes: week 1", "Use only letters, digits, spaces and - _ . · ( )"],
    ["a/../b", "Use only letters, digits, spaces and - _ . · ( )"],
    [" Notes", "The name can't start with a space."],
    ["Notes ", "The name can't end with a space or a dot."],
    ["Notes.", "The name can't end with a space or a dot."],
    ["..", "The name can't end with a space or a dot."],
    ["con", "“con” is reserved by Windows. Choose another name."],
    ["LPT1.notes", "“LPT1.notes” is reserved by Windows. Choose another name."],
  ])("rejects the name %j with 400 and writes nothing", async (name, message) => {
    harness = await createTestApp();

    const response = await postSession(harness, { name, files: [notes] });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: message });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual([]);
  });

  it("accepts a name in Chinese, as its folder name too", async () => {
    harness = await createTestApp();

    const response = await postSession(harness, { name: "水循环 第1周", files: [notes] });

    expect(response.status).toBe(201);
    expect((await response.json()).session).toMatchObject({ id: "水循环 第1周", title: "水循环 第1周" });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual(["水循环 第1周"]);
  });

  it("rejects a name already taken, compared case-insensitively, and leaves the first Session untouched", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [notes] });

    const response = await postSession(harness, {
      name: "WATER CYCLE",
      files: [{ name: "other.txt", content: "x" }],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "A Session called “Water cycle” already exists in this folder." });
    expect(readdirSync(join(harness.folders.sessionsFolder, "Water cycle", "docs"))).toEqual(["notes.txt"]);
  });

  it("gives the name's problem in Chinese with 中文", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [notes] });
    await setLanguage(harness, "zh");

    const taken = await postSession(harness, { name: "WATER CYCLE", files: [notes] });
    const reserved = await postSession(harness, { name: "con", files: [notes] });

    expect(await taken.json()).toEqual({ error: "这个文件夹里已经有名为“Water cycle”的会话了。" });
    expect(await reserved.json()).toEqual({ error: "“con”是 Windows 的保留名称，请换一个名字。" });
  });

  it("keeps only safe base names for the Document copies, numbering clashes", async () => {
    harness = await createTestApp();

    const response = await postSession(harness, {
      name: "Names",
      files: [
        { name: "notes.txt", content: "1" },
        { name: "Notes.txt", content: "2" },
        { name: "notes.txt", content: "3" },
        { name: "../../escape.txt", content: "4" },
        { name: "dir\\inner.md", content: "5" },
        { name: 'a<b>:c"d|e?f*.txt', content: "6" },
        { name: "trailing.md. .", content: "7" },
        { name: "CON.txt", content: "8" },
      ],
    });

    expect(response.status).toBe(201);
    const names = ["notes.txt", "Notes (2).txt", "notes (3).txt", "escape.txt", "inner.md", "a_b__c_d_e_f_.txt"];
    names.push("trailing.md", "_CON.txt");
    expect((await response.json()).session.files.map((d: { name: string }) => d.name)).toEqual(names);
    const docs = join(harness.folders.sessionsFolder, "Names", "docs");
    expect(readdirSync(docs).sort()).toEqual([...names].sort());
    expect(readFileSync(join(docs, "notes (3).txt"), "utf8")).toBe("3");
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual(["Names"]);
  });

  const ok = { name: "ok.md", content: "ok" };
  it.each([
    [[], "Add at least one document."],
    [
      [ok, { name: "slides.key", content: "x" }],
      "slides.key can't be used: only PDF, DOCX, PPTX, XLSX, CSV, HTML, TXT and MD files are supported.",
    ],
    [[ok, { name: "empty.txt", content: "" }], "empty.txt is empty."],
    [[ok, { name: "copy.md", content: "ok" }], "copy.md has the same content as ok.md."],
  ])("rejects the whole batch with 400 before writing anything (%#)", async (files, message) => {
    harness = await createTestApp();

    const response = await postSession(harness, { name: "Batch", files });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: message });
    expect(readdirSync(harness.folders.sessionsFolder)).toEqual([]);
  });

  it("checks a name made of letters from any language, and the guide's punctuation, as valid", async () => {
    harness = await createTestApp();

    const response = await postSession(harness, {
      name: "Café · Größe (v2)_draft-1.0",
      files: [notes],
    });

    expect(response.status).toBe(201);
  });

  it("counts any folder in the Sessions folder as taken, including a removed Session's", async () => {
    harness = await createTestApp();
    mkdirSync(join(harness.folders.sessionsFolder, "Old notes"));

    const response = await postSession(harness, {
      name: "old Notes",
      files: [notes],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "A Session called “Old notes” already exists in this folder." });
  });
});

describe("home data", () => {
  it("gives the Sessions folder and every name taken in it, for the form's live name checks", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [notes] });
    mkdirSync(join(harness.folders.sessionsFolder, "Removed one"));

    const response = await harness.request("/api/sessions");

    expect(response.status).toBe(200);
    const home = await response.json();
    expect(home.sessionsRoot).toBe(harness.folders.sessionsFolder);
    expect([...home.takenNames].sort()).toEqual(["Removed one", "Water cycle"]);
  });

  it("works before the Sessions folder exists", async () => {
    harness = await createTestApp();
    rmSync(harness.folders.sessionsFolder, { recursive: true });

    const home = await (await harness.request("/api/sessions")).json();
    const created = await postSession(harness, { name: "First", files: [notes] });

    expect(home.takenNames).toEqual([]);
    expect(created.status).toBe(201);
  });
});

describe("reading a Session", () => {
  it("returns the Session view by id", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [notes] });
    await harness.whenIdle("Water cycle");

    const response = await harness.request("/api/sessions/Water%20cycle");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      session: { id: "Water cycle", title: "Water cycle", files: [{ name: "notes.txt" }] },
      grill: { stage: "briefing" },
      busy: null,
      error: null,
    });
  });

  it("answers a damaged Session record with a server error, not a bad request", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Damaged", files: [notes] });
    writeFileSync(join(harness.folders.sessionsFolder, "Damaged", "session.json"), '{"id": "Damaged"}');

    const response = await harness.request("/api/sessions/Damaged");

    expect(response.status).toBe(500);
  });

  it("serves a Document copy with a viewer content type that can't be sniffed into a page", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Docs", files: [notes, { name: "paper.pdf", content: "%PDF-1.4 x" }] });

    const text = await harness.request("/api/sessions/Docs/documents/notes.txt");
    const textAsText = await harness.request("/api/sessions/Docs/documents/notes.txt?as=text");
    const pdf = await harness.request("/api/sessions/Docs/documents/paper.pdf?as=pdf");

    expect(text.status).toBe(200);
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(text.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await text.text()).toBe("abc");
    expect(await textAsText.text()).toBe("abc");
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(await pdf.text()).toBe("%PDF-1.4 x");
  });

  it("serves a Markdown Document holding markup as plain text, so it never runs as a page", async () => {
    harness = await createTestApp();
    const page = "<html><script>alert(1)</script></html>";
    await postSession(harness, { name: "Docs", files: [{ name: "page.md", content: page }] });

    for (const view of ["original", "text"]) {
      const response = await harness.request(`/api/sessions/Docs/documents/page.md?as=${view}`);

      expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(await response.text()).toBe(page);
    }
  });

  const noSession = "Session not found.";
  const noDocument = "Document not found.";
  it.each([
    ["an unknown Session", "/api/sessions/Nope", noSession],
    ["a Windows device name", "/api/sessions/CON", noSession],
    ["an id reaching outside", "/api/sessions/..%2Foutside", noSession],
    ["an id reaching outside with backslashes", "/api/sessions/..%5Coutside", noSession],
    ["an absolute id", `/api/sessions/${encodeURIComponent("C:\\outside")}`, noSession],
    ["a file that isn't a Document", "/api/sessions/Safe/documents/session.json", noDocument],
    [
      "a file reaching outside the Session",
      "/api/sessions/Safe/documents/..%2F..%2Foutside%2Fsession.json",
      noDocument,
    ],
    ["a view of a Document that has none", "/api/sessions/Safe/documents/notes.txt?as=pdf", noDocument],
    ["a Document of an unknown Session", "/api/sessions/Nope/documents/notes.txt", noSession],
    ["a Document of an id reaching outside", "/api/sessions/..%2Foutside/documents/notes.txt", noSession],
  ])("answers 404 for %s", async (_case, path, error) => {
    harness = await createTestApp();
    await postSession(harness, { name: "Safe", files: [notes] });
    // A valid Session record just outside the Sessions folder, which no request may reach.
    const outside = join(harness.folders.sessionsFolder, "..", "outside");
    mkdirSync(outside);
    cpSync(join(harness.folders.sessionsFolder, "Safe", "session.json"), join(outside, "session.json"));

    const response = await harness.request(path);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error });
  });
});
