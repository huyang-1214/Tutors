// Each Mode's instruction file, appended to Claude's system prompt. Copied verbatim from the guide (§3.4).
import { readFileSync } from "node:fs";

export const grillInstructions = readFileSync(new URL("./grillInstructions.md", import.meta.url), "utf8");
