import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { ClaudeRequest } from "../claude/runner";
import { createTestApp, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

describe("test harness", () => {
  it("restarts the app on the same folders, keeping what was written to them", async () => {
    harness = await createTestApp();
    const before = { ...harness.folders };
    writeFileSync(join(harness.folders.sessionsFolder, "marker.txt"), "kept");

    harness.restart();

    expect(harness.folders).toEqual(before);
    expect(readFileSync(join(harness.folders.sessionsFolder, "marker.txt"), "utf8")).toBe("kept");
    expect((await harness.request("/api/no-such-route")).status).toBe(404);
  });

  it("answers each step with fake Claude's reply unless the test sets its own", async () => {
    harness = await createTestApp();
    const brief = {
      step: "brief",
      context: { directions: "", documents: [{ name: "spec.pdf" }] },
      prompt: "Step: briefing.",
      replySchema: z.unknown(),
      mode: "grill",
      sessionFolder: harness.folders.sessionsFolder,
      model: "claude-opus-5-5",
      language: "en",
      instructions: "",
      effort: "high",
    } satisfies ClaudeRequest;

    const fake = await harness.runner.run(brief);
    harness.setReply("brief", (request) => ({ summary: `Custom for ${request.context.documents[0]?.name}` }));
    const custom = await harness.runner.run(brief);

    expect(fake.output).toMatchObject({
      ideas: expect.arrayContaining([expect.objectContaining({ sources: [{ file: "spec.pdf", page: 1 }] })]),
    });
    expect(custom.output).toEqual({ summary: "Custom for spec.pdf" });
  });
});

describe("API", () => {
  it("answers an unknown API path with a JSON 404", async () => {
    harness = await createTestApp();

    const response = await harness.request("/api/no-such-route");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found." });
  });

  it("serves the built web app, with every page route falling back to index.html", async () => {
    const webRoot = mkdtempSync(join(tmpdir(), "grill-web-"));
    try {
      mkdirSync(join(webRoot, "assets"));
      writeFileSync(join(webRoot, "index.html"), "<title>Learn &amp; Grill</title>");
      writeFileSync(join(webRoot, "assets", "app.js"), "console.log('app');");
      harness = await createTestApp({ webRoot });

      const home = await harness.request("/");
      const sessionPage = await harness.request("/sessions/Water%20cycle");
      const script = await harness.request("/assets/app.js");
      const unknownApi = await harness.request("/api/no-such-route");

      expect(await home.text()).toBe("<title>Learn &amp; Grill</title>");
      expect(await sessionPage.text()).toBe("<title>Learn &amp; Grill</title>");
      expect(script.headers.get("content-type")).toMatch(/^text\/javascript/);
      expect(await script.text()).toBe("console.log('app');");
      expect(unknownApi.status).toBe(404);
      expect(await unknownApi.json()).toEqual({ error: "Not found." });
    } finally {
      rmSync(webRoot, { recursive: true, force: true });
    }
  });
});
