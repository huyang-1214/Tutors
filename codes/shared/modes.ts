// What belongs to which Mode: commands by their schema, when the shared Key ideas may still change, and which
// commands a command cancels.
import {
  grillCommandSchema,
  learnCommandSchema,
  sharedCommandSchema,
  type GrillProgress,
  type LearnProgress,
  type Mode,
  type SessionCommand,
} from "./schemas";

// A shared command is about the Session itself (Briefing edits, title, glossary, Notes); any other belongs to a Mode.
export function modeOfCommand(command: SessionCommand): Mode | "shared" {
  if (sharedCommandSchema.safeParse(command).success) return "shared";
  if (grillCommandSchema.safeParse(command).success) return "grill";
  if (learnCommandSchema.safeParse(command).success) return "learn";
  throw new Error(`No Mode has the command ${command.type}.`);
}

// The command that starts a Mode on a Session: it writes the Briefing, or opens the one the other Mode wrote.
export function startCommandOf(mode: Mode): SessionCommand {
  return mode === "grill" ? { type: "start" } : { type: "learnStart" };
}

// The Mode past its Briefing, which locks the Key ideas: progress in it was earned on them as they stand. Null while
// they can still change: neither Mode has gone past its Briefing (a Mode not started counts as at it).
export function modeLockingIdeas(grill: GrillProgress | null, learn: LearnProgress | null): Mode | null {
  if (grill !== null && grill.stage !== "briefing") return "grill";
  if (learn !== null && learn.stage !== "briefing") return "learn";
  return null;
}

export function isBriefingEditable(grill: GrillProgress | null, learn: LearnProgress | null): boolean {
  return modeLockingIdeas(grill, learn) === null;
}

// The Mode a command starts over. Queued, it cancels every command working for that Mode (see `modesWorkedFor`), so
// no old result lands after it.
export function modeStartedOverBy(command: SessionCommand): Mode | null {
  if (command.type === "startOver") return "grill";
  if (command.type === "learnStartOver") return "learn";
  return null;
}

// The Modes a command works for, whose Start over cancels it: its own Mode, none for a shared command. translateSession
// works for neither until it says, piece by piece, whose piece it is translating (both Modes' for the Briefing).
export function modesWorkedFor(command: SessionCommand): Mode[] {
  const mode = modeOfCommand(command);
  return mode === "shared" ? [] : [mode];
}
