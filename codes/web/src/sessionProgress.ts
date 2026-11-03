// What the Mode pages' lists and Home's Continue list say of a Session's progress, in each Mode or in all it has
// started.
import type { Mode, SessionListItem } from "../../shared/schemas";
import type { HomeStrings } from "../../shared/strings/home";

type ListStrings = HomeStrings["lists"];

export function isFinishedIn(mode: Mode, item: SessionListItem): boolean {
  return mode === "grill" ? item.stage === "finished" : item.learnStage === "finished";
}

// "Reading documents" until the Briefing, then the Mode's part; a Learn not started yet is at its Briefing.
export function modeProgressText(mode: Mode, item: SessionListItem, strings: ListStrings): string {
  if (item.stage === "reading") return strings.readingDocuments;
  if (mode === "grill") {
    return item.stage === "briefing"
      ? strings.grillBriefing
      : strings.grillRound(item.roundCount, item.understoodCount, item.ideaCount);
  }
  if (item.learnStage === undefined || item.learnStage === "briefing") return strings.learnBriefing;
  const lessons = strings.learnLessons(item.lessonsDoneCount, item.ideaCount);
  return item.learnStage === "finished" ? `${lessons} · ${strings.learnFinished}` : lessons;
}

// "Reading documents" until the Briefing, then each started Mode's part: Learn's, then Grill's.
export function progressText(item: SessionListItem, strings: ListStrings): string {
  if (item.stage === "reading") return strings.readingDocuments;
  const parts: string[] = [];
  if (item.learnStage !== undefined) parts.push(modeProgressText("learn", item, strings));
  if (item.modes.includes("grill")) parts.push(modeProgressText("grill", item, strings));
  return parts.join(" · ");
}
