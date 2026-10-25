// Session name rules and suggestions. The name is also the Session's folder name, so the rules keep it a safe,
// portable Windows folder name. Checked live in the form and again on the server.
import { homeStrings, type NameRuleStrings } from "./strings/home";

export const maxSessionNameLength = 60;

// Letters (with their accents), digits, space and - _ . · ( )
const nameCharacters = String.raw`\p{L}\p{M}\p{Nd} _.·()-`;
const allowedCharacters = new RegExp(`^[${nameCharacters}]*$`, "u");
const disallowedCharacter = new RegExp(`[^${nameCharacters}]`, "gu");
const windowsReservedNames = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [`COM${n}`, `LPT${n}`]),
]);

// Every rule except uniqueness: what makes a string usable as a Session id at all. `messages` are the rules' messages
// in the Language they are shown in (`stringsFor(language).home.nameRules`); English when not given.
export function sessionNameFormatProblem(
  name: string,
  messages: NameRuleStrings = homeStrings.en.nameRules,
): string | null {
  if (name.trim() === "") return messages.empty;
  if (name.length > maxSessionNameLength) return messages.tooLong(maxSessionNameLength);
  if (name.startsWith(" ")) return messages.startsWithSpace;
  if (/[ .]$/.test(name)) return messages.endsWithSpaceOrDot;
  if (!allowedCharacters.test(name)) return messages.characters;
  if (isWindowsReservedName(name)) return messages.reserved(name);
  return null;
}

// Windows reserves these device names even with an extension ("CON.txt").
export function isWindowsReservedName(name: string): boolean {
  return windowsReservedNames.has((name.split(".")[0] ?? "").trimEnd().toUpperCase());
}

// takenNames: every folder already in the Sessions folder, removed Sessions included.
export function sessionNameProblem(
  name: string,
  takenNames: readonly string[],
  messages: NameRuleStrings = homeStrings.en.nameRules,
): string | null {
  const formatProblem = sessionNameFormatProblem(name, messages);
  if (formatProblem !== null) return formatProblem;
  const taken = findTakenName(name, takenNames);
  return taken === undefined ? null : messages.taken(taken);
}

// `<yyyy-mm-dd> <first file name>`, made to pass the rules, with " (2)", " (3)"… if it's taken.
export function suggestSessionName(today: Date, firstFileName: string, takenNames: readonly string[]): string {
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  const stem = firstFileName.replace(/\.[^.]*$/, "").replace(disallowedCharacter, " ");
  return freeName(`${date} ${stem}`, takenNames);
}

// `<original> copy`, made to pass the rules, with " (2)", " (3)"… if it's taken. `original` is the title shown, which
// can hold characters a folder name can't.
export function suggestCopyName(original: string, takenNames: readonly string[]): string {
  // A long title is cut, not " copy": room is left for " copy (2)".
  const stem = original
    .replace(disallowedCharacter, " ")
    .trim()
    .slice(0, maxSessionNameLength - " copy (2)".length);
  return freeName(`${stem.replace(/[ .]+$/, "")} copy`, takenNames);
}

// The first of `base`, `base (2)`, `base (3)`… that passes every rule, each cut to the length limit.
function freeName(rawBase: string, takenNames: readonly string[]): string {
  const base = rawBase.replace(/\s+/g, " ");
  for (let copy = 1; ; copy++) {
    const suffix = copy === 1 ? "" : ` (${copy})`;
    const name = base.slice(0, maxSessionNameLength - suffix.length).replace(/[ .]+$/, "") + suffix;
    if (sessionNameProblem(name, takenNames) === null) return name;
  }
}

function findTakenName(name: string, takenNames: readonly string[]): string | undefined {
  const lower = name.toLowerCase();
  return takenNames.find((taken) => taken.toLowerCase() === lower);
}
