import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listSessions, type Options, type Query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  defaultGrillFormats,
  defaultQuizLength,
  modelInfoSchema,
  type Language,
  type Lesson,
  type Session,
} from "../../shared/schemas";
import { lessonVisualsProblem } from "../../shared/visualChecks";
import { learnInstructions } from "./instructions";
import { createLearnTutor } from "./learnTutor";
import { briefReplySchema, lessonReplySchema } from "./replySchemas";
import type { CallSettings, ClaudeRequest, ClaudeRunner } from "./runner";
import { createSdkRunner } from "./sdkRunner";
import { createTranslator } from "./translator";
import { createGrillTutor } from "./tutor";

// The Effort each tool call ran at, as the SDK tells a PreToolUse hook ("after any silent downgrade for the selected
// model"): the SDK's `query()` is wrapped to add the hook, so a chosen Effort can be seen to reach the call. The init
// message's `effort` would say it too, but only some hosts publish it.
const seen = vi.hoisted(() => ({ toolEfforts: [] as (string | undefined)[] }));
type QueryFunction = (params: { prompt: string | AsyncIterable<SDKUserMessage>; options?: Options }) => Query;
vi.mock("@anthropic-ai/claude-agent-sdk", async (importOriginal) => {
  const sdk = await importOriginal<{ query: QueryFunction }>();
  const query: QueryFunction = ({ prompt, options }) =>
    sdk.query({
      prompt,
      options: {
        ...options,
        hooks: {
          ...options?.hooks,
          PreToolUse: [
            {
              hooks: [
                async (input) => {
                  seen.toolEfforts.push(input.effort?.level);
                  return {};
                },
              ],
            },
          ],
        },
      },
    });
  return { ...sdk, query };
});

const sessionFolder = mkdtempSync(join(tmpdir(), "grill-live-"));
afterAll(() => rmSync(sessionFolder, { recursive: true, force: true }));

// The Settings the live tests call Claude with: Sonnet 5.5 at medium, in `language`.
const liveSettings = (language: Language): CallSettings => ({
  language: () => language,
  model: () => "claude-sonnet-5-5",
  effort: () => "medium",
});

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
    seen.toolEfforts.length = 0;
    const base = {
      step: "brief",
      context: { directions: "", documents: [{ name: "water-cycle.pdf" }] },
      mode: "grill",
      sessionFolder,
      model: "claude-sonnet-5-5",
      language: "en",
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
    // It read the PDF at the Effort chosen.
    expect(seen.toolEfforts.length).toBeGreaterThan(0);
    expect(new Set(seen.toolEfforts)).toEqual(new Set(["low"]));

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
      "Write exactly 4 quiz questions.",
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
      step: "lesson",
      context: {
        lessonNumber: 1,
        idea: { id: "i1", title: "Evaporation", sources: [{ file: "water-cycle.pdf", page: 1 }] },
        lessonsDone: [],
      },
      mode: "learn",
      sessionFolder: learnFolder,
      model: "claude-sonnet-5-5",
      language: "en",
      instructions: learnInstructions,
      // Whether /teach and the schema hold is what this checks, not lesson depth.
      effort: "low",
      prompt,
      replySchema: lessonReplySchema,
    });

    const lesson = lessonReplySchema.parse(reply.output);
    for (const item of lesson.quiz) {
      expect(item.correctIndexes.every((index) => index < item.choices.length)).toBe(true);
    }
    expect(lesson.sections.flatMap(({ sources }) => sources.map(({ file }) => file))).toContain("water-cycle.pdf");
  });

  // Ticket visuals-03: through the Learn Tutor, so the Visual checks and the drop rule run on Claude's real reply.
  it("writes a Lesson on a document with numbers with a Visual that passes the checks", async () => {
    const visualsFolder = join(sessionFolder, "visuals-session");
    mkdirSync(join(visualsFolder, "docs"), { recursive: true });
    const text = [
      "# Simple and compound interest",
      "",
      "£1,000 is saved at 5% a year. Simple interest pays 5% of the starting sum each year; compound interest pays 5% of the balance, interest included.",
      "",
      "| Years | Simple interest | Compound interest |",
      "| --- | --- | --- |",
      "| 0 | £1,000.00 | £1,000.00 |",
      "| 2 | £1,100.00 | £1,102.50 |",
      "| 4 | £1,200.00 | £1,215.51 |",
      "| 6 | £1,300.00 | £1,340.10 |",
      "| 8 | £1,400.00 | £1,477.46 |",
      "| 10 | £1,500.00 | £1,628.89 |",
      "",
      "The gap between the two widens every year.",
    ].join("\n");
    writeFileSync(join(visualsFolder, "docs", "savings.md"), text);
    const now = new Date().toISOString();
    const idea = {
      id: "i1",
      title: "Compound interest pulls ahead",
      description: "Interest on interest makes compound savings grow faster than simple ones, by more each year.",
      sources: [{ file: "savings.md" }],
    };
    const session: Session = {
      id: "visuals-session",
      title: "Savings",
      createdAt: now,
      updatedAt: now,
      directions: "Compare simple and compound interest; show the numbers as a chart or table.",
      files: [{ name: "savings.md", type: "md", path: "docs/savings.md", sha256: "0".repeat(64) }],
      ideas: [idea],
      glossary: [],
      notes: [],
    };

    const documentTexts = new Map([["savings.md", text]]);
    const written = await createLearnTutor(createSdkRunner(), liveSettings("en"), () => defaultQuizLength).writeLesson({
      session,
      sessionFolder: visualsFolder,
      idea,
      lessonNumber: 1,
      lessonsDone: [],
      grill: null,
      documentTexts,
    });

    const { content } = written;
    const visuals = [...content.sections, content.example].flatMap(({ visual }) => visual ?? []);
    expect(visuals.length).toBeGreaterThan(0);
    expect(lessonVisualsProblem(content, documentTexts)).toBeNull();
  });

  // Ticket language-02: the Language instruction on the real system prompt, through the Grill Tutor's Briefing.
  it("writes a Briefing in Simplified Chinese with 中文 selected, still to the reply schema", async () => {
    const chineseFolder = join(sessionFolder, "chinese-session");
    mkdirSync(join(chineseFolder, "docs"), { recursive: true });
    writeOnePagePdf(join(chineseFolder, "docs", "water-cycle.pdf"), [
      "The Water Cycle",
      "Evaporation: the sun heats water in oceans and lakes, turning it into vapour that rises.",
      "Condensation: as the vapour rises it cools and forms tiny droplets, which gather as clouds.",
    ]);
    const sdk = createSdkRunner();
    const outputs: unknown[] = [];
    const runner: ClaudeRunner = {
      async run(request) {
        const reply = await sdk.run(request);
        outputs.push(reply.output);
        return reply;
      },
      compact: (request) => sdk.compact(request),
      listModels: () => sdk.listModels(),
    };
    const now = new Date().toISOString();

    const briefed = await createGrillTutor(runner, liveSettings("zh"), () => [...defaultGrillFormats]).brief({
      session: {
        id: "chinese-session",
        title: "Water cycle",
        createdAt: now,
        updatedAt: now,
        directions: "",
        files: [{ name: "water-cycle.pdf", type: "pdf", path: "docs/water-cycle.pdf", sha256: "0".repeat(64) }],
        ideas: [],
        glossary: [],
        notes: [],
      },
      sessionFolder: chineseFolder,
    });

    expect(briefed.summary).toMatch(/\p{Script=Han}/u);
    expect(outputs.length).toBeGreaterThan(0);
    for (const output of outputs) expect(briefReplySchema.safeParse(output).success).toBe(true);
  });

  // Ticket grill-formats-03: through the Grill Tutor, so the build-Round checks run on Claude's real reply (a hard
  // problem left after the one fix request throws).
  it("builds a Round with every Grill question format ticked that passes the checks", async () => {
    const roundFolder = join(sessionFolder, "round-session");
    mkdirSync(join(roundFolder, "docs"), { recursive: true });
    writeOnePagePdf(join(roundFolder, "docs", "water-cycle.pdf"), [
      "The Water Cycle",
      "Evaporation: the sun heats water in oceans and lakes, turning it into vapour that rises.",
      "Condensation: as the vapour rises it cools and forms tiny droplets, which gather as clouds.",
      "Precipitation: when the droplets grow heavy they fall as rain, snow or hail.",
    ]);
    const source = { file: "water-cycle.pdf", page: 1 };
    const ideas = [
      ["Evaporation", "The sun turns water in oceans and lakes into vapour that rises."],
      ["Condensation", "Rising vapour cools into droplets that gather as clouds."],
      ["Precipitation", "Heavy droplets fall as rain, snow or hail."],
    ].map(([title = "", description = ""], index) => ({ id: `i${index + 1}`, title, description, sources: [source] }));
    const now = new Date().toISOString();
    const outputs: unknown[] = [];
    const sdk = createSdkRunner();
    const runner: ClaudeRunner = {
      async run(request) {
        const reply = await sdk.run(request);
        outputs.push(reply.output);
        return reply;
      },
      compact: (request) => sdk.compact(request),
      listModels: () => sdk.listModels(),
    };

    const built = await createGrillTutor(runner, liveSettings("en"), () => ["open", "single", "multiple"]).buildRound({
      session: {
        id: "round-session",
        title: "Water cycle",
        createdAt: now,
        updatedAt: now,
        directions: "",
        files: [{ name: "water-cycle.pdf", type: "pdf", path: "docs/water-cycle.pdf", sha256: "0".repeat(64) }],
        ideas,
        glossary: [],
        notes: [],
      },
      sessionFolder: roundFolder,
      plan: {
        number: 1,
        kind: "normal",
        slots: [
          { ideaIds: ["i1"], level: 1 },
          { ideaIds: ["i2"], level: 2 },
          { ideaIds: ["i3"], level: 3 },
        ],
      },
      earlierRounds: [],
    });

    expect(built.questions).toHaveLength(3);
    // Apply level is open or multiple.
    expect(["multiple", undefined]).toContain(built.questions[2]?.choice?.format);
    for (const { choice } of built.questions) {
      if (choice === undefined) continue;
      expect(choice.quote.location.file).toBe("water-cycle.pdf");
      expect(choice.correctIndexes.every((index) => index < choice.choices.length)).toBe(true);
    }
    expect(outputs.length).toBeGreaterThan(0);
  });

  // Ticket translation-02: the translate step on real Claude, one-off, its reply passing the checks (else it throws).
  it("translates a Lesson into Chinese, keeping its structure, quote and maths", async () => {
    const now = new Date().toISOString();
    const source = { file: "money.pdf", page: 1 };
    const lesson: Lesson = {
      number: 1,
      kind: "idea",
      ideaIds: ["i1"],
      createdAt: now,
      fileName: "0001-compound-interest.html",
      content: {
        title: "Compound interest",
        whyItMatters: "It decides how fast your savings grow, which is what your plan depends on.",
        sections: [
          {
            heading: "What it is",
            text: "**Compound interest** is interest paid on interest. The page puts it this way: “interest is added to the principal, so the interest itself earns interest”.",
            sources: [source],
          },
          {
            heading: "The formula",
            text: "After $n$ years at rate $r$, a sum $P$ grows to:\n\n$$A = P(1 + r)^n$$\n\nIn words: multiply by one plus the rate, once for every year.",
            sources: [source],
          },
        ],
        example: { text: "100 saved at 10% a year is 110 after one year and 121 after two.", source },
        recap: ["Interest earns interest.", "Time matters more than the starting sum."],
        buildsOnIdeaIds: [],
        referenceEntries: [{ label: "Compound growth", text: "$A = P(1 + r)^n$" }],
      },
      quiz: [
        {
          question: "What does compound interest earn interest on?",
          kind: "single",
          choices: ["The interest already added", "Only the starting sum", "Nothing after year one"],
          correctIndexes: [0],
          explanation: "Interest is added to the principal, so later interest is paid on it too.",
        },
        {
          question: "Which make a compounded sum grow faster?",
          kind: "multiple",
          choices: ["A higher rate", "More years", "A smaller sum"],
          correctIndexes: [0, 1],
          explanation: "The rate and the years are in the formula's growth; a smaller sum only grows less.",
        },
      ],
      writtenIn: "en",
    };
    const session: Session = {
      id: "translate-session",
      title: "Savings",
      createdAt: now,
      updatedAt: now,
      directions: "For my savings plan.",
      files: [{ name: "money.pdf", type: "pdf", path: "docs/money.pdf", sha256: "0".repeat(64) }],
      ideas: [],
      glossary: [],
      notes: [],
    };

    const translated = await createTranslator(createSdkRunner(), liveSettings("zh")).translatePiece({
      records: { session, grill: null, learn: { stage: "active", lessons: [lesson], sideQuestions: [] } },
      piece: { kind: "lesson", lessonNumber: 1 },
      target: "zh",
      sessionFolder,
    });

    const text = translated.learn?.lessons[0]?.translations?.zh;
    expect(text?.content.title).toMatch(/\p{Script=Han}/u);
    expect(text?.content.sections[0]?.text).toContain(
      "interest is added to the principal, so the interest itself earns interest",
    );
    expect(text?.content.sections[1]?.text).toContain("$$A = P(1 + r)^n$$");
    expect(text?.quiz.map(({ choices }) => choices.length)).toEqual([3, 3]);
  });

  // Ticket model-and-directions-02: "Update models" on the real login. The listing runs in the temp folder and
  // persists no session, so it leaves no transcript there.
  it("lists the login's models with display names and Effort levels, leaving no transcript", async () => {
    const conversationsBefore = new Set((await listSessions({ dir: tmpdir() })).map(({ sessionId }) => sessionId));

    const models = await createSdkRunner().listModels();

    expect(models.length).toBeGreaterThan(0);
    for (const row of models) expect(modelInfoSchema.parse(row).displayName).not.toBe("");
    expect(models.some(({ supportedEffortLevels }) => supportedEffortLevels.length > 0)).toBe(true);
    const left = (await listSessions({ dir: tmpdir() })).filter(({ sessionId }) => !conversationsBefore.has(sessionId));
    expect(left).toEqual([]);
  });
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
