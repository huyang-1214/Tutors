// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { GrillProgress, LearnProgress, Lesson, Question, SessionView } from "../../../shared/schemas";
import { BriefingScreen } from "./BriefingScreen";
import { LearnScreen } from "./LearnScreen";
import { RoundScreen } from "./RoundScreen";
import { SummaryScreen } from "./SummaryScreen";

afterEach(cleanup);
// jsdom lays nothing out, so it has no scrolling; the Round scrolls to its top as it opens.
beforeAll(() => {
  Element.prototype.scrollTo ??= () => {};
});

// While Claude works, every command button is disabled, except what sends no command (navigation, panels, the
// source viewer, the theme), "↺ Start over" (it cancels Claude's work) and the model select (guide 04 §4.6).

const busy: SessionView["busy"] = { command: { type: "sideQuestion", question: "Why rain?" }, message: "Asking…" };
const error: SessionView["error"] = { command: { type: "nextRound" }, message: "Claude's buildRound reply was bad." };

const quote = { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } };
const open: Question = {
  id: "r1q1",
  text: "What does the sun do?",
  ideaIds: ["i1"],
  level: 1,
  hints: [],
  gaveUp: false,
};
const closed: Question = {
  id: "r1q2",
  text: "What do clouds do?",
  ideaIds: ["i2"],
  level: 1,
  hints: [],
  gaveUp: false,
  answer: "Nothing.",
  verdicts: [{ ideaId: "i2", verdict: "wrong" }],
  feedback: "Clouds drop rain.",
  quote,
};

function viewWith(grill: GrillProgress): SessionView {
  return {
    session: {
      id: "Water cycle",
      title: "Water cycle",
      createdAt: "2026-10-24T10:00:00.000Z",
      updatedAt: "2026-10-24T10:00:00.000Z",
      model: "claude-opus-5-5",
      directions: "",
      files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
      briefing: { summary: "Water moves between sea, sky and land." },
      ideas: [
        { id: "i1", title: "Evaporation", description: "The sun lifts water.", sources: [quote.location] },
        { id: "i2", title: "Rain", description: "Clouds drop water.", sources: [quote.location] },
      ],
      glossary: [{ term: "Vapour", definition: "Water as a gas." }],
      notes: [],
    },
    grill,
    learn: null,
    translation: { missingPieces: 3, minutes: 2 },
    busy,
    error,
  };
}

const progress = (stage: GrillProgress["stage"], questions: Question[]): GrillProgress => ({
  stage,
  sdkSessionId: "c1",
  ideaProgress: [
    { ideaId: "i1", status: "unseen", level: 1 },
    { ideaId: "i2", status: "missed", level: 1 },
  ],
  rounds: questions.length === 0 ? [] : [{ number: 1, kind: "normal", questions }],
  sideQuestions: [{ question: "What is vapour?", answer: "Water as a gas.", location: quote.location, isHint: false }],
});

const send = async () => null;

// Every button on the page (a clickable idea text included) by its text, split by whether it can be pressed.
function buttons(): { enabled: string[]; disabled: string[] } {
  const all = screen.getAllByRole("button");
  const isDisabled = (button: HTMLElement) =>
    (button as HTMLButtonElement).disabled || button.getAttribute("aria-disabled") === "true";
  const label = (button: HTMLElement) => button.textContent ?? "";
  return {
    enabled: all.filter((button) => !isDisabled(button)).map(label),
    disabled: all.filter(isDisabled).map(label),
  };
}

const modelSelect = () => screen.getByRole("combobox", { name: "Model" }) as HTMLSelectElement;

describe("while Claude is busy", () => {
  it.each<[string, () => ReactElement, { enabled: string[]; disabled: string[] }]>([
    [
      "the Briefing",
      () => {
        const view = viewWith({ ...progress("briefing", []), sideQuestions: [] });
        return <BriefingScreen mode="grill" view={view} send={send} />;
      },
      {
        enabled: ["← Grill", "✏ Rename", "✏ Directions", "📘 Learn", "⧉ Copy as new session", "🌙", "Not now"],
        disabled: [
          "Translate",
          "Retry",
          "Say that again, simpler",
          "Evaporation",
          "remove",
          "The sun lifts water.",
          "Rain",
          "remove",
          "Clouds drop water.",
          "＋ Add idea",
          "Start Round 1 →",
        ],
      },
    ],
    [
      "a Round with an open Question",
      () => {
        const view = viewWith(progress("active", [open, closed]));
        return <RoundScreen view={view} grill={view.grill!} send={send} onSummary={() => {}} />;
      },
      {
        enabled: [
          "← Grill",
          "✏ Rename",
          "✏ Directions",
          "💡 Key ideas 0/2 ▾",
          "📘 Learn",
          "↺ Start over",
          "⧉ Copy as new session",
          "🌙",
          "Not now",
          "📄 water, p.1",
          "📘 Learn this",
          "📄 water, p.1",
        ],
        disabled: [
          "📝 Summary so far",
          "Translate",
          "Retry",
          "Hint (3 left)",
          "I don't know",
          "Submit",
          "Say that again, simpler",
          "🧹 Clear",
          "🗜 Compact",
          "Ask",
          "Say that again, simpler",
          "✎",
          "🗑",
        ],
      },
    ],
    [
      "a Round with every Question closed",
      () => {
        const view = viewWith(progress("active", [closed]));
        return <RoundScreen view={view} grill={view.grill!} send={send} onSummary={() => {}} />;
      },
      {
        enabled: [
          "← Grill",
          "✏ Rename",
          "✏ Directions",
          "💡 Key ideas 0/2 ▾",
          "📘 Learn",
          "↺ Start over",
          "⧉ Copy as new session",
          "🌙",
          "Not now",
          "📄 water, p.1",
          "📘 Learn this",
          "📄 water, p.1",
        ],
        disabled: [
          "📝 Summary so far",
          "Translate",
          "Retry",
          "Say that again, simpler",
          "Next round →",
          "🧹 Clear",
          "🗜 Compact",
          "Ask",
          "Say that again, simpler",
          "✎",
          "🗑",
        ],
      },
    ],
    [
      "the Summary",
      () => {
        const view = viewWith({
          ...progress("finished", [closed]),
          summary: { overview: "Rain needs work.", takeaways: [] },
        });
        return <SummaryScreen view={view} grill={view.grill!} send={send} />;
      },
      {
        enabled: [
          "← Grill",
          "✏ Rename",
          "✏ Directions",
          "📘 Learn",
          "↺ Start over",
          "⧉ Copy as new session",
          "🌙",
          "Not now",
          "＋ New session",
          "⧉ Copy as new session",
          "← Back to Grill",
          "📄 water, p.1",
          "📄 water, p.1",
        ],
        disabled: ["Translate", "Retry", "Say that again, simpler"],
      },
    ],
  ])(
    "leaves only buttons that send no command, Start over and the model select usable on %s",
    (_case, page, expected) => {
      render(page());

      expect(buttons()).toEqual(expected);
      expect(modelSelect().disabled).toBe(false);
    },
  );

  it("leaves only buttons that send no command, selecting written Lessons, Start over and the model select usable on Learn", () => {
    const lesson: Lesson = {
      number: 1,
      kind: "idea",
      ideaIds: ["i1"],
      createdAt: "2026-10-24T10:00:00.000Z",
      fileName: "0001-why-water-rises.html",
      content: {
        title: "Why water rises",
        whyItMatters: "It matters.",
        sections: [{ heading: "The sun", text: "Heat lifts water.", sources: [quote.location] }],
        example: { text: "A sunny day." },
        recap: ["Heat lifts water."],
        buildsOnIdeaIds: [],
        referenceEntries: [],
      },
      quiz: [
        {
          question: "What lifts water?",
          kind: "single",
          choices: ["Heat", "Wind", "Cold"],
          correctIndexes: [0],
          explanation: "Heat.",
          chosenIndexes: [1],
        },
        {
          question: "Which are true?",
          kind: "multiple",
          choices: ["Sun", "Moon", "Sea"],
          correctIndexes: [0, 2],
          explanation: "Both.",
        },
      ],
    };
    const learn: LearnProgress = {
      stage: "active",
      sdkSessionId: "c2",
      lessons: [lesson],
      sideQuestions: [{ question: "What is vapour?", answer: "Water as a gas.", location: quote.location }],
    };
    const view: SessionView = {
      ...viewWith(progress("active", [])),
      learn,
      busy: { command: { type: "learnSideQuestion", question: "Why?" }, message: "Asking Claude…" },
      error: { command: { type: "openLesson", ideaId: "i2" }, message: "Claude's lesson reply was invalid twice." },
    };

    render(<LearnScreen view={view} learn={learn} send={send} />);

    expect(buttons()).toEqual({
      enabled: [
        "← Learn",
        "✏ Rename",
        "✏ Directions",
        "🔥 Grill",
        "↺ Start over",
        "⧉ Copy as new session",
        "🌙",
        "Not now",
        "📄 Evaporation⬜",
        "📄 water, p.1",
        "🔥 Grill me on this",
        "📄 water, p.1",
        "📌 Add as note",
        "＋ Add",
      ],
      disabled: [
        "Translate",
        "○ Rain❌",
        "Next lesson →",
        "Retry",
        "↺ Redo quiz",
        "Redo",
        "Check",
        "↻ Regenerate lesson",
        "🧹 Clear",
        "🗜 Compact",
        "Ask",
        "Say that again, simpler",
        "📘 Add to this lesson",
        "✎",
        "🗑",
      ],
    });
    expect(modelSelect().disabled).toBe(false);
  });
});
