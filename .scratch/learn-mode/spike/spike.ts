// Learn spike (ticket 01): does `/teach` work with the app's Learn options and structured output?
// Run: npm run spike (SPIKE_MODEL overrides the model). Four calls on a small PDF, the way the app will make them:
//   1. brief, prompt starting "/teach " (a new Learn conversation)
//   2. lesson for i1, resuming 1
//   3. lesson for i2 in a fresh conversation: "/teach " + step prompt, then the fresh-conversation context after "\n\n"
//   4. "/wait-what" Simplify, resuming 2's conversation
// Every tool call, tool error and permission denial is logged, and the Session folder is listed before and after,
// to see whether teach tries to write workspace files, search the web, run commands or question the learner.
import { query, type Options, type SDKMessage, type SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";

const model = process.env.SPIKE_MODEL ?? "claude-opus-5-5";
const workFolder = join(import.meta.dirname, "work");
const sessionFolder = join(workFolder, "session");
const repo = join(import.meta.dirname, "..", "..", "..");
const instructionsPath = join(repo, "codes", "server", "claude", "learnInstructions.md");
const guidePath = join(repo, "guidance", "03-CLAUDE-INTEGRATION.md");

// --- Reply schemas (drafts of what ticket 03 will put in replySchemas.ts) ---------------------------------------
const location = z.object({
  file: z.string().min(1),
  page: z.number().int().optional(),
  slide: z.number().int().optional(),
  sheet: z.string().optional(),
  heading: z.string().optional(),
});
const glossaryTerm = z.object({ term: z.string().min(1), definition: z.string().min(1), source: location.optional() });
const briefSchema = z.object({
  summary: z.string().min(1),
  ideas: z
    .array(z.object({ title: z.string().min(1), description: z.string().min(1), sources: z.array(location).min(1) }))
    .min(5)
    .max(12),
  glossary: z.array(glossaryTerm),
});
const lessonSchema = z.object({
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
  newGlossaryTerms: z.array(glossaryTerm).optional(),
});
const simplifySchema = z.object({ simpler: z.string().min(1) });
type Brief = z.infer<typeof briefSchema>;
type Lesson = z.infer<typeof lessonSchema>;

function toClaudeJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema);
  return rest;
}

// --- The app's Learn options (sdkRunner.ts with mode "learn", stepCaller's high effort) --------------------------
function learnOptions(instructions: string, replySchema: z.ZodType, resume?: string): Options {
  return {
    cwd: sessionFolder,
    model,
    effort: "high",
    ...(resume === undefined ? {} : { resume }),
    settingSources: ["user"],
    skills: ["domain-modeling", "wait-what"],
    tools: ["Read"],
    allowedTools: ["Read"],
    permissionMode: "dontAsk",
    strictMcpConfig: true,
    systemPrompt: { type: "preset", preset: "claude_code", append: instructions },
    outputFormat: { type: "json_schema", schema: toClaudeJsonSchema(replySchema) },
  };
}

type CallLog = {
  name: string;
  seconds: number;
  conversationId?: string;
  subtype?: string;
  turns?: number;
  costUsd?: number;
  toolCalls: string[];
  toolErrors: string[];
  permissionDenials: unknown[];
  assistantText: string[];
  initSkills?: string[];
  initSlashCommands?: string[];
  initTools?: string[];
  output?: unknown;
  schemaProblem?: string;
};

async function call(name: string, prompt: string, options: Options, schema: z.ZodType): Promise<CallLog> {
  const started = performance.now();
  const log: CallLog = { name, seconds: 0, toolCalls: [], toolErrors: [], permissionDenials: [], assistantText: [] };
  let result: SDKResultMessage | undefined;
  for await (const message of query({ prompt, options }) as AsyncIterable<SDKMessage>) {
    if (message.type === "system" && message.subtype === "init") {
      log.initSkills = message.skills;
      log.initSlashCommands = message.slash_commands;
      log.initTools = message.tools;
    }
    if (message.type === "assistant") {
      for (const block of message.message.content) {
        if (block.type === "tool_use") log.toolCalls.push(`${block.name} ${short(JSON.stringify(block.input), 200)}`);
        if (block.type === "text" && block.text.trim() !== "") log.assistantText.push(short(block.text, 400));
      }
    }
    if (message.type === "user" && Array.isArray(message.message.content)) {
      for (const block of message.message.content) {
        if (typeof block === "object" && block.type === "tool_result" && block.is_error === true) {
          log.toolErrors.push(short(JSON.stringify(block.content), 300));
        }
      }
    }
    if (message.type === "result") result = message;
  }
  log.seconds = Math.round((performance.now() - started) / 100) / 10;
  log.conversationId = result?.session_id;
  log.subtype = result?.subtype;
  log.turns = result?.num_turns;
  log.costUsd = result?.total_cost_usd;
  log.permissionDenials = result?.permission_denials ?? [];
  const output = result?.subtype === "success" ? result.structured_output : undefined;
  log.output = output;
  const parsed = schema.safeParse(output);
  if (!parsed.success) log.schemaProblem = parsed.error.message;
  console.log(`${name}: ${log.subtype} in ${log.seconds}s, ${log.turns} turns, tools=${log.toolCalls.length}`);
  return log;
}

// --- Prompts, as guide §3.3 / §3.6 and tutor.ts write them ------------------------------------------------------
const directions = "I explain this to a primary school class next week. Focus on how water moves, without jargon.";
const directionsLine = `Directions from the learner: ${directions}`;
const documentLines = ["- water-cycle.pdf: docs/water-cycle.pdf"];
const ideaLine = (id: string, idea: Brief["ideas"][number]): string => `- ${id}: ${idea.title}. ${idea.description}`;
const glossaryLine = (terms: string[]): string =>
  `Glossary so far: ${terms.length === 0 ? "(empty)" : terms.join(", ")}. Put any other term of jargon you use in newGlossaryTerms, with a plain-words definition and its location.`;

function briefPrompt(): string {
  return [
    "Step: briefing.",
    directionsLine,
    "Documents:",
    ...documentLines,
    "Read every document, then return:",
    "- summary: 3 to 6 sentences on what the documents are about and why they matter, for a newcomer, shaped by the directions.",
    "- ideas: 5 to 12 key ideas the learner must understand, most important first for the directions. Each has a title, a one-sentence description and at least one source location.",
    "- glossary: the documents' key terms, each with a plain-words definition and its location.",
  ].join("\n");
}

function lessonPrompt(brief: Brief, index: number, done: string, glossary: string[]): string {
  const id = `i${index + 1}`;
  const idea = brief.ideas[index];
  if (idea === undefined) throw new Error(`The brief has no idea ${id}`);
  return [
    `Step: lesson for key idea ${id}.`,
    directionsLine,
    "Key ideas:",
    ...brief.ideas.map((each, i) => ideaLine(`i${i + 1}`, each)),
    `Lessons done so far: ${done}.`,
    "Grill statuses: Grill hasn't questioned the learner yet.",
    `Teach ${id}: ${idea.title}. ${idea.description}`,
    `Its source locations: ${JSON.stringify(idea.sources)}.`,
    glossaryLine(glossary),
    "Return the lesson JSON.",
  ].join("\n");
}

function freshContext(brief: Brief): string {
  return [
    "This conversation continues an existing session.",
    directionsLine,
    "Documents:",
    ...documentLines,
    "Key ideas:",
    ...brief.ideas.map((each, i) => ideaLine(`i${i + 1}`, each)),
  ].join("\n");
}

// --- Checks --------------------------------------------------------------------------------------------------
// Guide §3.6 quiz check (hard) and word-count check (soft).
function quizProblems(lesson: Lesson): string[] {
  return lesson.quiz.flatMap((item, k) => {
    const problems: string[] = [];
    const indexes = item.correctIndexes;
    if (new Set(indexes).size !== indexes.length) problems.push(`q${k + 1}: duplicate correct index`);
    if (indexes.some((i) => i >= item.choices.length)) problems.push(`q${k + 1}: index out of range`);
    if (item.kind === "single" && indexes.length !== 1) problems.push(`q${k + 1}: single with ${indexes.length} correct`);
    if (item.kind === "multiple" && indexes.length < 2) problems.push(`q${k + 1}: multiple with ${indexes.length} correct`);
    const words = item.choices.map((c) => c.trim().split(/\s+/).length);
    if (new Set(words).size > 1) problems.push(`q${k + 1}: choices of ${words.join(", ")} words (soft)`);
    return problems;
  });
}

function instructionsMatchGuide(instructions: string): boolean {
  const block = /## 3\.5[^\n]*\n+```markdown\n([\s\S]*?)\n```\n/.exec(readFileSync(guidePath, "utf8"))?.[1];
  return block !== undefined && block.trim() === instructions.trim();
}

function listFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(sessionFolder, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .sort();
}

function short(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

// A two-paragraph text PDF, written by hand so the spike has no fixture to keep.
function writeSmallPdf(path: string): void {
  const lines = [
    "The Water Cycle",
    "Evaporation: the sun heats water in oceans and lakes, turning it into vapour that rises.",
    "Condensation: as the vapour rises it cools and forms tiny droplets, which gather as clouds.",
    "Precipitation: when the droplets grow heavy they fall back to the ground as rain or snow.",
    "Collection: rain runs into rivers, lakes and the ground, and flows back to the sea.",
    "Transpiration: plants draw water from the soil and release vapour from their leaves.",
    "Rainfall rate: R = V / t, the volume of rain V that falls in a time t.",
  ];
  const text = lines.map((line, i) => `BT /F1 ${i === 0 ? 18 : 11} Tf 72 ${720 - i * 24} Td (${line}) Tj ET`).join("\n");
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

function renderGlossaryFile(terms: Brief["glossary"]): string {
  return ["# Session glossary", "", ...terms.flatMap(({ term, definition }) => [`**${term}**:`, definition, ""])].join(
    "\n",
  );
}

// --- Run -----------------------------------------------------------------------------------------------------
rmSync(workFolder, { recursive: true, force: true });
mkdirSync(join(sessionFolder, "docs"), { recursive: true });
writeSmallPdf(join(sessionFolder, "docs", "water-cycle.pdf"));
const instructions = readFileSync(instructionsPath, "utf8");
const filesBefore = listFiles(sessionFolder);
const calls: CallLog[] = [];

const brief = await call("1 brief (/teach, new)", `/teach ${briefPrompt()}`, learnOptions(instructions, briefSchema), briefSchema);
calls.push(brief);
const briefed = briefSchema.safeParse(brief.output);
if (briefed.success) {
  writeFileSync(join(sessionFolder, "GLOSSARY.md"), renderGlossaryFile(briefed.data.glossary));
  const glossary = briefed.data.glossary.map(({ term }) => term);

  const lesson1 = await call(
    "2 lesson i1 (resumed)",
    lessonPrompt(briefed.data, 0, "(none)", glossary),
    learnOptions(instructions, lessonSchema, brief.conversationId),
    lessonSchema,
  );
  calls.push(lesson1);
  const lesson1Title = lessonSchema.safeParse(lesson1.output).data?.title ?? "?";

  const lesson2 = await call(
    "3 lesson i2 (/teach, fresh context)",
    `/teach ${lessonPrompt(briefed.data, 1, `i1 (${lesson1Title})`, glossary)}\n\n${freshContext(briefed.data)}`,
    learnOptions(instructions, lessonSchema),
    lessonSchema,
  );
  calls.push(lesson2);

  calls.push(
    await call(
      "4 simplify (/wait-what, resumed)",
      `/wait-what Say this again in simpler words for a newcomer, then return it as "simpler":\n\n${briefed.data.summary}`,
      learnOptions(instructions, simplifySchema, lesson1.conversationId),
      simplifySchema,
    ),
  );
}

const lessons = calls.flatMap((c) => {
  const parsed = lessonSchema.safeParse(c.output);
  return parsed.success ? [{ call: c.name, quizProblems: quizProblems(parsed.data) }] : [];
});
const report = {
  model,
  instructionsMatchGuide: instructionsMatchGuide(instructions),
  teachInSlashCommands: brief.initSlashCommands?.includes("teach"),
  waitWhatInSlashCommands: brief.initSlashCommands?.includes("wait-what"),
  initTools: brief.initTools,
  newFilesInSessionFolder: listFiles(sessionFolder).filter((f) => !filesBefore.includes(f) && f !== "GLOSSARY.md"),
  lessons,
  calls,
};
writeFileSync(join(workFolder, "report.json"), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    { ...report, calls: calls.map(({ output: _o, initSkills: _s, initSlashCommands: _c, ...rest }) => rest) },
    null,
    2,
  ),
);
