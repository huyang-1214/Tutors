// Slice 0 spike (ticket 01): one throwaway script proving the guide's §3.2 SDK options work on this machine.
// Run: npm run spike. The first process makes the schema-shaped call on a small PDF, then spawns a second
// process that resumes the same Claude conversation by its id.
// npm run spike:tools prints the init tools with and without strictMcpConfig, aborting before any model call.
import { query, type Options, type SDKResultMessage, type SDKSystemMessage } from "@anthropic-ai/claude-agent-sdk";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const model = process.env.SPIKE_MODEL ?? "claude-sonnet-5-5";
const sessionFolder = join(import.meta.dirname, "work", "session");
const guidePath = join(import.meta.dirname, "..", "..", "..", "guidance", "03-CLAUDE-INTEGRATION.md");
const resultPrefix = "RESULT ";

const factsSchema = z.object({
  documentTitle: z.string().min(1),
  keyFacts: z.array(z.string().min(1)).length(3),
});
const recallSchema = z.object({ secondFact: z.string().min(1) });
// What the resume process prints after `resultPrefix`.
const resumeReportSchema = z.object({
  seconds: z.number(),
  conversationId: z.string().optional(),
  secondFact: z.string().optional(),
  error: z.string().optional(),
});
type ResumeReport = z.infer<typeof resumeReportSchema>;

// Guide §3.2: z.toJSONSchema minus the `$schema` key.
function toClaudeJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema);
  return rest;
}

function grillInstructions(): string {
  const block = /## 3\.4[^\n]*\n+```markdown\n([\s\S]*?)\n```\n/.exec(readFileSync(guidePath, "utf8"))?.[1];
  if (block === undefined) throw new Error("Grill instructions block not found in guide §3.4");
  return block;
}

function guideOptions(extra: Partial<Options>): Options {
  return {
    cwd: sessionFolder,
    model,
    settingSources: ["user"],
    skills: ["grilling", "domain-modeling", "wait-what"],
    tools: ["Read"],
    allowedTools: ["Read"],
    permissionMode: "dontAsk",
    systemPrompt: { type: "preset", preset: "claude_code", append: grillInstructions() },
    abortController: new AbortController(),
    ...extra,
  };
}

type QueryRun = { init?: SDKSystemMessage; result?: SDKResultMessage; seconds: number };

async function runQuery(prompt: string, options: Options): Promise<QueryRun> {
  const started = performance.now();
  const out: QueryRun = { seconds: 0 };
  for await (const message of query({ prompt, options })) {
    if (message.type === "system" && message.subtype === "init") out.init = message;
    if (message.type === "result") out.result = message;
  }
  out.seconds = Math.round((performance.now() - started) / 100) / 10;
  return out;
}

function structuredOutput(run: QueryRun): unknown {
  return run.result?.subtype === "success" ? run.result.structured_output : undefined;
}

// A one-page text PDF, written by hand so the spike has no fixture to keep.
function writeSmallPdf(path: string): void {
  const lines = [
    "The Water Cycle",
    "Evaporation: the sun heats water in oceans and lakes, turning it into vapour that rises.",
    "Condensation: as the vapour rises it cools and forms tiny droplets, which gather as clouds.",
    "Precipitation: when the droplets grow heavy they fall back to the ground as rain or snow.",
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

type Check = { name: string; pass: boolean; detail: string };

function spawnResume(conversationId: string): ResumeReport {
  const child = spawnSync(process.execPath, [import.meta.filename, "resume", conversationId], { encoding: "utf8" });
  const line = child.stdout.split("\n").find((l) => l.startsWith(resultPrefix));
  if (!line) return { seconds: 0, error: `exit ${child.status}: ${child.stderr}` };
  return resumeReportSchema.parse(JSON.parse(line.slice(resultPrefix.length)));
}

async function firstProcess(): Promise<void> {
  mkdirSync(join(sessionFolder, "docs"), { recursive: true });
  writeSmallPdf(join(sessionFolder, "docs", "water-cycle.pdf"));
  const checks: Check[] = [];

  const first = await runQuery(
    [
      "Step: spike.",
      "Documents:",
      "- water-cycle.pdf: PDF docs/water-cycle.pdf",
      "Read the document, then return its title and exactly three key facts from it, in the order they appear.",
    ].join("\n"),
    guideOptions({ outputFormat: { type: "json_schema", schema: toClaudeJsonSchema(factsSchema) } }),
  );
  const init = first.init;
  checks.push({
    name: "apiKeySource is none",
    pass: init?.apiKeySource === "none",
    detail: `apiKeySource=${init?.apiKeySource}`,
  });
  checks.push({
    name: "grilling in init skills",
    pass: init?.skills.includes("grilling") ?? false,
    detail: `skills=${JSON.stringify(init?.skills)}`,
  });
  const parsed = factsSchema.safeParse(structuredOutput(first));
  checks.push({
    name: "structured output validates",
    pass: parsed.success,
    detail: [
      `subtype=${first.result?.subtype}`,
      `output=${JSON.stringify(structuredOutput(first))}`,
      parsed.error?.message ?? "",
    ].join(" ").trim(),
  });

  const conversationId = first.result?.session_id;
  const resume: ResumeReport = conversationId ? spawnResume(conversationId) : { seconds: 0, error: "no id" };
  const expected = parsed.data?.keyFacts[1];
  checks.push({
    name: "second process resumes the conversation",
    pass: !!expected && normalise(resume.secondFact) === normalise(expected),
    detail: [
      `id=${conversationId} resumedId=${resume.conversationId}`,
      `expected=${JSON.stringify(expected)} got=${JSON.stringify(resume.secondFact)}`,
      resume.error ?? "",
    ].join(" ").trim(),
  });

  // Guide §3.2 says the SDK rejects a schema that keeps draft 2020-12's `$schema` key. Check it still does.
  let withSchemaKey: string;
  try {
    const keptSchema = z.toJSONSchema(z.object({ ok: z.boolean() }));
    const r = await runQuery(
      "Return ok set to true. Read nothing.",
      guideOptions({ outputFormat: { type: "json_schema", schema: keptSchema } }),
    );
    withSchemaKey = `subtype=${r.result?.subtype} output=${JSON.stringify(structuredOutput(r))} in ${r.seconds}s`;
  } catch (error) {
    withSchemaKey = `threw: ${error instanceof Error ? error.message : String(error)}`;
  }

  const report = {
    model,
    claudeCodeVersion: init?.claude_code_version,
    timings: { firstCallSeconds: first.seconds, resumeSeconds: resume.seconds },
    initTools: init?.tools,
    initPermissionMode: init?.permissionMode,
    checks,
    withSchemaKey,
  };
  writeFileSync(join(import.meta.dirname, "work", "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = checks.every((c) => c.pass) ? 0 : 1;
}

async function resumeProcess(conversationId: string): Promise<void> {
  const r = await runQuery(
    "Without reading the document again: what was the second key fact in your previous reply? " +
      "Return it word for word as secondFact.",
    guideOptions({
      resume: conversationId,
      outputFormat: { type: "json_schema", schema: toClaudeJsonSchema(recallSchema) },
    }),
  );
  const output = recallSchema.safeParse(structuredOutput(r));
  const report: ResumeReport = {
    seconds: r.seconds,
    conversationId: r.result?.session_id,
    secondFact: output.data?.secondFact,
    error: output.success ? undefined : `subtype=${r.result?.subtype} ${output.error.message}`,
  };
  console.log(resultPrefix + JSON.stringify(report));
}

// The init message arrives before the model is called, so aborting on it spends nothing.
async function toolsProcess(): Promise<void> {
  mkdirSync(sessionFolder, { recursive: true });
  for (const strictMcpConfig of [false, true]) {
    const abortController = new AbortController();
    try {
      for await (const message of query({ prompt: "hi", options: guideOptions({ strictMcpConfig, abortController }) })) {
        if (message.type === "system" && message.subtype === "init") {
          console.log(`strictMcpConfig=${strictMcpConfig}: tools=${JSON.stringify(message.tools)}`);
          abortController.abort();
        }
      }
    } catch (error) {
      if (!abortController.signal.aborted) throw error;
    }
  }
}

function normalise(text: string | undefined): string {
  return (text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const [mode, conversationId] = process.argv.slice(2);
if (mode === "resume" && conversationId) await resumeProcess(conversationId);
else if (mode === "tools") await toolsProcess();
else await firstProcess();
