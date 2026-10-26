// Each Mode's instruction file, appended to Claude's system prompt. Copied verbatim from the guide (§3.4, §3.5).
import { readFileSync } from "node:fs";
import type { Language } from "../../shared/schemas";

export const grillInstructions = readFileSync(new URL("./grillInstructions.md", import.meta.url), "utf8");
export const learnInstructions = readFileSync(new URL("./learnInstructions.md", import.meta.url), "utf8");
// The translate step's, outside both Modes (ticket translation-02).
export const translationInstructions = readFileSync(new URL("./translationInstructions.md", import.meta.url), "utf8");

// The Language instruction for 中文, copied exactly from the spec. The prompts stay English; this alone says what
// Claude writes in.
export const chineseInstruction =
  "Language: write everything you produce for the learner in Simplified Chinese (简体中文): summaries, Key idea titles and descriptions, glossary terms and definitions, lessons, quizzes, questions, hints, feedback, answers, simpler versions and summaries. Keep every quote from the documents exactly as it appears there, in its own language. When a term comes from documents in another language, write the Chinese term followed by the documents' own term in brackets the first time you use it, for example 复利 (compound interest); in the glossary, the term is the Chinese term alone and its definition starts with the documents' term in brackets. When asked to say something more simply, use short, plain Chinese sentences; rules about simplified English do not apply. The learner may write in Chinese or English: judge the meaning, never the language. JSON keys, ids and fixed values stay exactly as specified.";

// A Mode's instructions in the Language: Chinese appends its instruction after a blank line; English adds nothing, so
// its requests are exactly what they were before the Setting. The system prompt goes with every call, resumes
// included, so a switch takes effect mid-conversation.
export function instructionsIn(language: Language, instructions: string): string {
  return language === "zh" ? `${instructions}\n\n${chineseInstruction}` : instructions;
}
