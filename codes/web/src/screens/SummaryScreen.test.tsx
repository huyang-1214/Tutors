// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GrillProgress, Question, SessionView } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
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

function renderInChinese(view: SessionView) {
  render(
    <LanguageProvider initial="zh">
      <SummaryScreen view={view} grill={view.grill!} send={async () => null} onBack={() => {}} />
    </LanguageProvider>,
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const heading = (name: string) => screen.getByRole("heading", { name });
// Matches the element of the given tag whose whole text, rendered Claude text included, is `text`.
const wholeText = (tag: string, text: string) => (_: string, element: Element | null) =>
  element?.tagName === tag && element.textContent === text;

describe("the Summary in Chinese", () => {
  it("labels the Finished Summary's actions and sections", () => {
    renderInChinese(viewWith(progress("finished")));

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
    renderInChinese(viewWith(progress("active", { summary: undefined })));

    heading("📝 目前的总结");
    button("← 返回题目");
    screen.getByText("总结还没有写。");
    button("现在就写");
    cleanup();

    renderInChinese(
      viewWith(
        progress("active", { rounds: [{ number: 1, kind: "normal", questions: [unanswered] }], sideQuestions: [] }),
      ),
    );

    expect(screen.getAllByText("无。")).toHaveLength(2);
  });
});
