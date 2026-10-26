// What the Translation tests share: records built by hand, and a Session studied through the test app.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import type { GlossaryTerm, KeyIdea, Round } from "../../shared/schemas";
import { withTranslation } from "../../shared/translations";
import { postSession, sendCommand, type TestApp } from "./testApp";

// A Claude-written Key idea, `i<n>`, found on page n of water.pdf.
export const idea = (n: number, extra: Partial<KeyIdea> = {}): KeyIdea => ({
  id: `i${n}`,
  title: `Idea ${n}`,
  description: `What idea ${n} is.`,
  sources: [{ file: "water.pdf", page: n }],
  ...extra,
});

// A Claude-written glossary entry.
export const term = (name: string, extra: Partial<GlossaryTerm> = {}): GlossaryTerm => ({
  term: name,
  definition: `What ${name} means.`,
  source: { file: "water.pdf", page: 1 },
  ...extra,
});

// The Session the API tests study.
export const id = "Water cycle";
export const water = { name: "water.pdf", content: "%PDF-1.4 water" };
// The quote Claude's grading gives.
export const quote = { text: "Rain runs down to the sea in rivers.", location: { file: "water.pdf", page: 4 } };

// Sends a command to the Session and waits until it is done.
export async function send(app: TestApp, command: unknown): Promise<void> {
  expect((await sendCommand(app, id, command)).status).toBe(200);
  await app.whenIdle(id);
}

// A file in the Session folder, by its path there.
export function folderFile(app: TestApp, path: string): string {
  return readFileSync(join(app.folders.sessionsFolder, id, path), "utf8");
}

// A record in the Session folder as saved, by its path there.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- records are checked field by field
export function savedRecord(app: TestApp, path: string): any {
  return JSON.parse(folderFile(app, path));
}

// The Lesson Claude writes.
export const lessonReply = {
  title: "Why water rises",
  whyItMatters: "Your class needs to see how water moves.",
  sections: [
    {
      heading: "The sun warms the sea",
      text: "Warm water turns into vapour.",
      sources: [{ file: "water.pdf", page: 1 }],
    },
  ],
  example: { text: "A sunny day at the sea.", source: { file: "water.pdf", page: 1 } },
  recap: ["The sun warms water.", "Vapour rises."],
  buildsOnIdeaIds: [],
  referenceEntries: [{ label: "Evaporation", text: "Sun warms water, vapour rises." }],
  quiz: [0, 1, 2, 3].map((n) => ({
    question: `Question ${n + 1}?`,
    kind: "single",
    choices: ["Heat from the sun", "Wind across the waves", "Cold air from above"],
    correctIndexes: [0],
    explanation: "The sun's heat does it.",
  })),
};

// A Session written with Claude's replies in English: the Briefing, Grill's Round 1, and Learn's first Lesson (`lesson`,
// else `lessonReply`). Its grading and Summary are scripted for later steps.
export async function studiedInEnglish(app: TestApp, lesson: object = lessonReply): Promise<void> {
  app.setReply("brief", () => ({
    summary: "Water moves between sea, sky and land.",
    ideas: ["Evaporation", "Rain", "Rivers", "Ice", "Clouds"].map((title, index) => ({
      title,
      description: `What ${title} is.`,
      sources: [{ file: "water.pdf", page: index + 1 }],
    })),
    glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
  }));
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `Question ${number} of round 1?` })),
  }));
  app.setReply("grade", (request) => ({
    verdicts: request.context.ideas.map(({ id: ideaId }) => ({ ideaId, verdict: "partial" })),
    feedback: "Half right.",
    quote,
  }));
  app.setReply("summarize", (request) => ({
    overview: "You know the sun's part.",
    takeaways: request.context.ideas.map(({ id: ideaId, title }) => ({ ideaId, takeaway: `Remember ${title}.` })),
  }));
  app.setReply("lesson", () => lesson);
  await postSession(app, { name: id, directions: "For a geography exam.", files: [water] });
  await app.whenIdle(id);
  await send(app, { type: "acceptBriefing" });
  await send(app, { type: "learnStart" });
  await send(app, { type: "learnAcceptBriefing" });
}

// The Round with a hand-made Chinese Translation of its Questions and Hints.
export const roundInChinese = (round: Round): Round =>
  withTranslation(round, "zh", {
    questions: round.questions.map(({ id: questionId, hints }) => ({
      id: questionId,
      text: `[中文] 第 ${questionId} 题？`,
      hints: hints.map((hint) => `[中文] ${hint}`),
    })),
  });
