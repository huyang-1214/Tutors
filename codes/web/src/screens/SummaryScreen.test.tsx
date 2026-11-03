// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { GrillProgress, Question, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { SummaryScreen } from "./SummaryScreen";

afterEach(cleanup);

const location = { file: "water.pdf", page: 1 };
const missed: Question = {
  id: "r1q1",
  text: "What do clouds do?",
  ideaIds: ["i2"],
  level: 2,
  hints: ["Look up."],
  gaveUp: false,
  answer: "Nothing.",
  verdicts: [{ ideaId: "i2", verdict: "wrong" }],
  feedback: "Clouds drop rain.",
};
const unanswered: Question = {
  id: "r1q2",
  text: "What does the sun do?",
  ideaIds: ["i1"],
  level: 1,
  hints: [],
  gaveUp: false,
};

function viewWith(grill: GrillProgress, directions = ""): SessionView {
  return {
    session: {
      id: "Water cycle",
      title: "Water cycle",
      createdAt: "2026-10-24T10:00:00.000Z",
      updatedAt: "2026-10-24T10:00:00.000Z",
      model: "claude-opus-5-5",
      directions,
      files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
      briefing: { summary: "Water moves between sea, sky and land." },
      ideas: [
        { id: "i1", title: "Evaporation", description: "The sun lifts water.", sources: [location] },
        { id: "i2", title: "Rain", description: "Clouds drop water.", sources: [] },
      ],
      glossary: [],
      notes: [],
    },
    grill,
    learn: null,
    translation: null,
    busy: null,
    error: null,
  };
}

const progress = (stage: GrillProgress["stage"], extra: Partial<GrillProgress> = {}): GrillProgress => ({
  stage,
  sdkSessionId: "c1",
  ideaProgress: [
    { ideaId: "i1", status: "understood", level: 2 },
    { ideaId: "i2", status: "missed", level: 1 },
  ],
  rounds: [{ number: 1, kind: "final", questions: [missed, unanswered] }],
  sideQuestions: [{ question: "Why rain?", answer: "Think of cold air.", isHint: true }],
  summary: { overview: "Rain needs work.", takeaways: [] },
  ...extra,
});

// A Multiple choice Question answered with one right option and one wrong.
const wrongPicks: Question = {
  id: "r1q1",
  text: "What speeds up evaporation?",
  ideaIds: ["i1"],
  level: 2,
  format: "multiple",
  choices: ["Heat from the sun", "Salt in the sea", "Warm air", "Cold rocks"],
  correctIndexes: [2, 0],
  explanation: "Heat and warm air both help.",
  quote: { text: "The sun heats the sea.", location },
  picked: [0, 1],
  hints: [],
  gaveUp: false,
  verdicts: [{ ideaId: "i1", verdict: "wrong" }],
  feedback: "Heat and warm air both help.",
};
const withPicks = progress("finished", { rounds: [{ number: 1, kind: "normal", questions: [wrongPicks] }] });

function renderSummary(view: SessionView) {
  render(<SummaryScreen view={view} grill={view.grill!} send={async () => null} onBack={() => {}} />);
}

function renderSummaryInChinese(view: SessionView) {
  renderInChinese(<SummaryScreen view={view} grill={view.grill!} send={async () => null} onBack={() => {}} />);
}

const button = (name: string) => screen.getByRole("button", { name });
const heading = (name: string) => screen.getByRole("heading", { name });
// Matches the element of the given tag whose whole text, rendered Claude text included, is `text`.
const wholeText = (tag: string, text: string) => (_: string, element: Element | null) =>
  element?.tagName === tag && element.textContent === text;

describe("the Finished Summary's actions", () => {
  afterEach(() => history.replaceState(null, "", "/"));

  it("start a new Session or a Copy on Home, or go back to the Grill page", async () => {
    history.replaceState(null, "", "/sessions/Water%20cycle/grill");
    const user = userEvent.setup();
    renderSummary(viewWith(progress("finished")));

    await user.click(button("＋ New session"));
    expect(window.location.pathname + window.location.search).toBe("/");
    // The summary's own, not the top bar's.
    await user.click(screen.getAllByRole("button", { name: "⧉ Copy as new session" }).at(-1)!);
    expect(window.location.pathname + window.location.search).toBe("/?copyFrom=Water%20cycle");
    await user.click(button("← Back to Grill home"));
    expect(window.location.pathname).toBe("/grill");
  });
});

describe("a choice Question in the Summary", () => {
  it("shows the options picked as the Answer, and the right options under the mistake", () => {
    renderSummary(viewWith(withPicks));

    // In the mistakes and in the history.
    expect(screen.getAllByText("Heat from the sun; Salt in the sea")).toHaveLength(2);
    // Tagged as the Question card tags them.
    screen.getByText(wholeText("P", "Right answer Heat from the sun; Warm air"));
    expect(screen.getByText("Right answer").className).toBe("tag");
  });

  it("in Chinese", () => {
    renderSummaryInChinese(viewWith(withPicks));

    expect(screen.getAllByText("Heat from the sun；Salt in the sea")).toHaveLength(2);
    screen.getByText(wholeText("P", "正确答案 Heat from the sun；Warm air"));
    expect(screen.getByText("正确答案").className).toBe("tag");
  });
});

describe("the Summary in Chinese", () => {
  it("labels the Finished Summary's actions and sections", () => {
    renderSummaryInChinese(viewWith(progress("finished")));

    heading("🎉 已完成");
    button("＋ 新建会话");
    button("← 返回考问首页");
    for (const name of ["学习方向", "概述", "关键概念", "错误与纠正", "术语表", "问答记录", "附带问题"]) heading(name);
    screen.getByText("（无）");
    screen.getByText("已理解 · 解释");
    screen.getByText("未理解 · 热身");
    screen.getByText(wholeText("STRONG", "第 1 轮，第 1 题"));
    screen.getByText(wholeText("SUMMARY", "第 1 轮 · 最终轮 · 2 道题"));
    screen.getByText(wholeText("STRONG", "第 2 题"));
    screen.getByText((_, element) => element?.tagName === "P" && element.textContent!.endsWith(" · 1 条提示"));
    screen.getByText("—— 尚未作答 ——");
    screen.getByText(wholeText("P", "（这是提示，因为问的是一道还没答完的题）Think of cold air."));
  });

  it("labels the Summary so far, unwritten, and the empty lists", () => {
    renderSummaryInChinese(viewWith(progress("active", { summary: undefined })));

    heading("📝 目前的总结");
    button("← 返回题目");
    screen.getByText("总结还没有写。");
    button("现在就写");
    cleanup();

    renderSummaryInChinese(
      viewWith(
        progress("active", { rounds: [{ number: 1, kind: "normal", questions: [unanswered] }], sideQuestions: [] }),
      ),
    );

    expect(screen.getAllByText("无。")).toHaveLength(2);
  });
});
