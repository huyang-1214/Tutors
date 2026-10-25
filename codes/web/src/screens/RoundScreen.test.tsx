// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { GrillProgress, Question, Round, SessionView } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
import { RoundScreen } from "./RoundScreen";

afterEach(cleanup);
// jsdom lays nothing out, so it has no scrolling; the Round scrolls to its top as it opens.
beforeAll(() => {
  Element.prototype.scrollTo ??= () => {};
});

const quote = { text: "The sun heats the sea.", location: { file: "water.pdf", page: 1 } };
const open: Question = {
  id: "r1q1",
  text: "What does the sun do?",
  ideaIds: ["i1"],
  level: 1,
  hints: ["Think of heat."],
  gaveUp: false,
};
const closed: Question = {
  id: "r1q2",
  text: "What do clouds do?",
  ideaIds: ["i1", "i2"],
  level: 2,
  hints: ["Look up."],
  gaveUp: false,
  answer: "They drop rain.",
  verdicts: [
    { ideaId: "i1", verdict: "correct" },
    { ideaId: "i2", verdict: "partial" },
  ],
  feedback: "Clouds drop rain.",
  quote,
};

function viewWith(rounds: Round[], ideaProgress: GrillProgress["ideaProgress"]): SessionView {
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
        { id: "i2", title: "Rain", description: "Clouds drop water.", sources: [] },
      ],
      glossary: [],
      notes: [],
    },
    grill: { stage: "active", sdkSessionId: "c1", ideaProgress, rounds, sideQuestions: [] },
    learn: null,
    busy: null,
    error: null,
  };
}

function renderInChinese(view: SessionView) {
  render(
    <LanguageProvider initial="zh">
      <RoundScreen view={view} grill={view.grill!} send={async () => null} onSummary={() => {}} />
    </LanguageProvider>,
  );
}

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
// Matches the element of the given tag whose whole text, rendered Claude text included, is `text`.
const wholeText = (tag: string, text: string) => (_: string, element: Element | null) =>
  element?.tagName === tag && element.textContent === text;

describe("a Round in Chinese", () => {
  it("labels an open Question's hints, answer box and buttons", () => {
    renderInChinese(viewWith([{ number: 1, kind: "normal", questions: [open] }], []));

    screen.getByText(wholeText("STRONG", "第 1 题"));
    screen.getByText(wholeText("P", "概念：Evaporation"));
    screen.getByText(wholeText("P", "💡 提示 1：Think of heat."));
    const answer = screen.getByRole("textbox", { name: "你对第 1 题的回答" }) as HTMLTextAreaElement;
    expect(answer.placeholder).toBe("用你自己的话回答……");
    expect(button("提示（还剩 2 条）").title).toBe("每条提示都比上一条更详细");
    button("我不知道");
    button("提交");
  });

  it("labels a closed Question's feedback and its links to Learn", () => {
    const gaveUp: Question = {
      ...open,
      id: "r1q3",
      gaveUp: true,
      verdicts: [{ ideaId: "i1", verdict: "gave-up" }],
      feedback: "The sun heats the sea.",
    };
    renderInChinese(viewWith([{ number: 1, kind: "normal", questions: [closed, gaveUp] }], []));

    screen.getByText(wholeText("P", "概念：Evaporation、Rain"));
    // The Verdict name before it is the shared label's.
    screen.getByText(
      (_, element) =>
        element?.className === "feedback-verdict" &&
        element.textContent!.endsWith(" Evaporation（用了提示，因此算作部分正确）"),
    );
    expect(screen.getAllByRole("button", { name: /^📘 学习这个概念/ }).map((link) => link.textContent)).toEqual([
      "📘 学习这个概念：Evaporation",
      "📘 学习这个概念：Rain",
      "📘 学习这个概念",
    ]);
    screen.getByText("—— 我不知道 ——");
  });

  it("labels the Round, its next step and the Key ideas panel", () => {
    renderInChinese(
      viewWith(
        [{ number: 1, kind: "normal", questions: [closed] }],
        [
          { ideaId: "i1", status: "understood", level: 2 },
          { ideaId: "i2", status: "partial", level: 1 },
        ],
      ),
    );

    screen.getByRole("heading", { name: "第 1 轮" });
    expect(button("📝 目前的总结").title).toBe("Claude 先写下你现在的掌握情况；回来后考问接着进行");
    button("💡 关键概念 1/2 ▾");
    screen.getByRole("heading", { name: "已理解 1/2 个关键概念" });
    expect(screen.getByTitle(/^The sun lifts water\./).title).toBe("The sun lifts water.\n📄 water，第 1 页");
    screen.getByLabelText("已理解");
    screen.getByLabelText("部分理解");
    screen.getByRole("heading", { name: "术语表" });
    button("下一轮 →");
  });

  it("labels a Final round and the step into one", () => {
    const understood: GrillProgress["ideaProgress"] = [
      { ideaId: "i1", status: "understood", level: 4 },
      { ideaId: "i2", status: "understood", level: 4 },
    ];
    renderInChinese(viewWith([{ number: 3, kind: "normal", questions: [closed] }], understood));
    button("开始最终轮 →");
    cleanup();

    renderInChinese(viewWith([{ number: 4, kind: "final", questions: [open] }], understood));

    screen.getByRole("heading", { name: "第 4 轮 最终轮" });
    screen.getByText("每道题都把几个关键概念联系起来，难度为考问级。每道题都不用提示并全部答对，才算通过。");
  });
});
