// Each Mode's instruction file, appended to Claude's system prompt. Copied verbatim from the guide (§3.4, §3.5).
import { readFileSync } from "node:fs";

export const grillInstructions = readFileSync(new URL("./grillInstructions.md", import.meta.url), "utf8");
export const learnInstructions = readFileSync(new URL("./learnInstructions.md", import.meta.url), "utf8");
