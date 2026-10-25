// The Learn Tutor: one method per step, in Learn's own Claude conversation with the Learn instruction file. Each new
// conversation starts with `/teach `, which loads the teach skill (it can't be listed in the SDK's skills).
import { learnInstructions } from "./instructions";
import { createModeSteps, type ModeSteps } from "./modeSteps";
import type { ClaudeRunner } from "./runner";

// The Briefing, looking up added ideas, Simplify and Compact, in Learn's conversation.
export type LearnTutor = ModeSteps;

export function createLearnTutor(runner: ClaudeRunner): LearnTutor {
  return createModeSteps(runner, { mode: "learn", instructions: learnInstructions, newConversationCommand: "/teach " });
}
