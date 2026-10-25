import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { learnInstructions } from "./instructions";
import type { ClaudeRequest } from "./runner";
import { createSdkRunner } from "./sdkRunner";

const sessionFolder = mkdtempSync(join(tmpdir(), "grill-live-"));
afterAll(() => rmSync(sessionFolder, { recursive: true, force: true }));

const factsSchema = z.object({ documentTitle: z.string().min(1), firstStage: z.string().min(1) });
const recallSchema = z.object({ documentTitle: z.string().min(1) });

describe("SDK ClaudeRunner (live)", () => {
  it("reads a PDF in the Session folder, replies to the schema, and resumes the Claude conversation", async () => {
    mkdirSync(join(sessionFolder, "docs"));
    writeOnePagePdf(join(sessionFolder, "docs", "water-cycle.pdf"), [
      "The Water Cycle",
      "Evaporation: the sun heats water in oceans and lakes, turning it into vapour that rises.",
      "Condensation: as the vapour rises it cools and forms tiny droplets, which gather as clouds.",
    ]);
    const runner = createSdkRunner();
    const base = {
      step: "brief",
      context: { directions: "", documents: [{ name: "water-cycle.pdf" }] },
      mode: "grill",
      sessionFolder,
      model: "claude-sonnet-5-5",
      instructions: "You read documents in docs/ and reply with the JSON each message asks for.",
      // Resuming is what this checks; low effort keeps it quick.
      effort: "low",
    } satisfies Partial<ClaudeRequest>;

    const first = await runner.run({
      ...base,
      prompt: "Read docs/water-cycle.pdf, then return its title and the first stage of the cycle it names, one word.",
      replySchema: factsSchema,
    });

    expect(factsSchema.parse(first.output)).toMatchObject({ documentTitle: "The Water Cycle" });
    expect(first.sdkSessionId).not.toBe("");

    const second = await runner.run({
      ...base,
      sdkSessionId: first.sdkSessionId,
      prompt: "Without reading the document again: what was its title?",
      replySchema: recallSchema,
    });

    expect(recallSchema.parse(second.output)).toEqual({ documentTitle: "The Water Cycle" });
    expect(second.sdkSessionId).toBe(first.sdkSessionId);
  });

  // Learn's first call in a fresh conversation (Learn spike, ticket 01): "/teach " first, the session context after.
  it("writes a schema-shaped lesson under /teach with the Learn instructions", async () => {
    const learnFolder = join(sessionFolder, "learn-session");
    mkdirSync(join(learnFolder, "docs"), { recursive: true });
    writeOnePagePdf(join(learnFolder, "docs", "water-cycle.pdf"), [
      "The Water Cycle",
      "Evaporation: the sun heats water in oceans and lakes, turning it into vapour that rises.",
      "Condensation: as the vapour rises it cools and forms tiny droplets, which gather as clouds.",
    ]);
    const ideas = [
      "- i1: Evaporation. The sun turns water in oceans and lakes into vapour that rises.",
      "- i2: Condensation. Rising vapour cools into droplets that gather as clouds.",
    ];
    const prompt = [
      "/teach Step: lesson for key idea i1.",
      "Directions from the learner: (none given: cover the documents' main ideas)",
      "Key ideas:",
      ...ideas,
      "Lessons done so far: (none).",
      "Grill statuses: Grill hasn't questioned the learner yet.",
      "Teach i1: Evaporation. The sun turns water in oceans and lakes into vapour that rises.",
      'Its source locations: [{"file":"water-cycle.pdf","page":1}].',
      "Glossary so far: (empty). Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.",
      "Return the lesson JSON.",
      "",
      "This conversation continues an existing session.",
      "Directions from the learner: (none given: cover the documents' main ideas)",
      "Documents:",
      "- water-cycle.pdf: docs/water-cycle.pdf",
      "Key ideas:",
      ...ideas,
    ].join("\n");

    const reply = await createSdkRunner().run({
      // No lesson step exists until ticket 03; the SDK runner sends only the prompt and options.
      step: "brief",
      context: { directions: "", documents: [{ name: "water-cycle.pdf" }] },
      mode: "learn",
      sessionFolder: learnFolder,
      model: "claude-sonnet-5-5",
      instructions: learnInstructions,
      // Whether /teach and the schema hold is what this checks, not lesson depth.
      effort: "low",
      prompt,
      replySchema: draftLessonSchema,
    });

    const lesson = draftLessonSchema.parse(reply.output);
    for (const item of lesson.quiz) {
      expect(item.correctIndexes.every((index) => index < item.choices.length)).toBe(true);
    }
    expect(lesson.sections.flatMap(({ sources }) => sources.map(({ file }) => file))).toContain("water-cycle.pdf");
  });
});

// The lesson reply as the spike drafted it (guide §3.6). Ticket 03 moves the real one into replySchemas.ts.
const location = z.object({ file: z.string().min(1), page: z.number().int().optional() });
const draftLessonSchema = z.object({
  title: z.string().min(1),
  whyItMatters: z.string().min(1),
  sections: z
    .array(z.object({ heading: z.string().min(1), text: z.string().min(1), sources: z.array(location).min(1) }))
    .min(1)
    .max(6),
  example: z.object({ text: z.string().min(1), source: location.optional() }),
  recap: z.array(z.string().min(1)).min(2).max(5),
  buildsOnIdeaIds: z.array(z.string()),
  referenceEntries: z.array(z.object({ label: z.string().min(1), text: z.string().min(1) })),
  quiz: z
    .array(
      z.object({
        question: z.string().min(1),
        kind: z.enum(["single", "multiple"]),
        choices: z.array(z.string().min(1)).min(3).max(5),
        correctIndexes: z.array(z.number().int().min(0)).min(1),
        explanation: z.string().min(1),
      }),
    )
    .min(2)
    .max(4),
});

// A one-page text PDF written by hand, so the live suite needs no fixture file.
function writeOnePagePdf(path: string, lines: string[]): void {
  const text = lines
    .map((line, i) => `BT /F1 ${i === 0 ? 18 : 11} Tf 72 ${720 - i * 24} Td (${line}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  writeFileSync(path, pdf, "latin1");
}
