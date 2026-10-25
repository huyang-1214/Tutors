// Can Claude read a PDF over 10 pages on this machine? Read requires `pages` for those, and `pages` needs pdftoppm.
// Run: node pdfcheck.ts. One Sonnet call, low effort, on a 12-page text PDF with a different word on each page.
import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const folder = join(import.meta.dirname, "work", "long");
mkdirSync(join(folder, "docs"), { recursive: true });
const words = ["apple", "brick", "cedar", "delta", "ember", "fjord", "grove", "harbor", "iris", "juniper", "kelp", "lagoon"];
writePdf(join(folder, "docs", "long.pdf"), words.map((w, i) => `Page ${i + 1}: the word on this page is ${w}.`));

const schema = z.object({ wordOnPage11: z.string() });
const { $schema: _dropped, ...jsonSchema } = z.toJSONSchema(schema);
const started = performance.now();
for await (const message of query({
  prompt: "Read docs/long.pdf and return the word given on page 11.",
  options: {
    cwd: folder,
    model: "claude-sonnet-5-5",
    effort: "low",
    settingSources: ["user"],
    tools: ["Read"],
    allowedTools: ["Read"],
    permissionMode: "dontAsk",
    strictMcpConfig: true,
    outputFormat: { type: "json_schema", schema: jsonSchema },
  },
}) as AsyncIterable<SDKMessage>) {
  if (message.type === "assistant") {
    for (const block of message.message.content) {
      if (block.type === "tool_use") console.log("tool_use", block.name, JSON.stringify(block.input));
    }
  }
  if (message.type === "user" && Array.isArray(message.message.content)) {
    for (const block of message.message.content) {
      if (typeof block === "object" && block.type === "tool_result") {
        console.log(block.is_error === true ? "tool_error" : "tool_ok", JSON.stringify(block.content).slice(0, 300));
      }
    }
  }
  if (message.type === "result") {
    const output = message.subtype === "success" ? message.structured_output : undefined;
    console.log("result", message.subtype, JSON.stringify(output), `${Math.round(performance.now() - started) / 1000}s`);
    console.log("expected", words[10]);
  }
}

// A text PDF with one line per page, written by hand.
function writePdf(path: string, pages: string[]): void {
  const objects: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  const kids: string[] = [];
  const font = 3 + pages.length * 2;
  pages.forEach((line, i) => {
    const pageId = 3 + i * 2;
    const text = `BT /F1 14 Tf 72 720 Td (${line}) Tj ET`;
    kids.push(`${pageId} 0 R`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${pageId + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    );
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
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
