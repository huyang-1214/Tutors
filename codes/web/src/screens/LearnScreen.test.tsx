// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { LearnProgress, Lesson, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { LearnScreen } from "./LearnScreen";

afterEach(cleanup);

const location = { file: "water.pdf", page: 1 };

const lesson = (number: number, ideaId: string, answered: boolean): Lesson => ({
  number,
  kind: "idea",
  ideaIds: [ideaId],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: `000${number}-lesson.html`,
  content: {
    title: ideaId === "i1" ? "水为什么会上升" : "雨",
    whyItMatters: "很重要。",
    sections: [{ heading: "太阳", text: "热让水上升。", sources: [location], addedFromQuestion: true }],
    example: { text: "晴天。" },
    recap: ["热让水上升。"],
    buildsOnIdeaIds: ideaId === "i2" ? ["i1"] : [],
    referenceEntries: [],
  },
  quiz: [
    {
      question: "什么让水上升？",
      kind: "single",
      choices: ["热", "风"],
      correctIndexes: [0],
      explanation: "热。",
      ...(answered ? { chosenIndexes: [0] } : {}),
    },
  ],
});

function viewWith(learn: LearnProgress): SessionView {
  return {
    session: {
      id: "Water cycle",
      title: "Water cycle",
      createdAt: "2026-10-24T10:00:00.000Z",
      updatedAt: "2026-10-24T10:00:00.000Z",
      model: "claude-opus-5-5",
      directions: "",
      files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
      briefing: { summary: "水在海洋、天空和陆地之间流动。" },
      ideas: [
        { id: "i1", title: "蒸发", description: "太阳把水带上天。", sources: [location] },
        { id: "i2", title: "降雨", description: "云把水落下。", sources: [location] },
      ],
      glossary: [],
      notes: [],
    },
    grill: null,
    learn,
    translation: null,
    busy: null,
    error: null,
  };
}

const send = async () => null;

function renderLearnInChinese(learn: LearnProgress) {
  renderInChinese(<LearnScreen view={viewWith(learn)} learn={learn} send={send} />);
  return userEvent.setup();
}

describe("Next lesson", () => {
  const unfinishedFirst: LearnProgress = {
    stage: "active",
    sdkSessionId: "c1",
    lessons: [lesson(1, "i1", false)],
    sideQuestions: [],
  };

  it("moves on to the next idea while the open Lesson's Quiz is unanswered, instead of staying on it", async () => {
    const sent: unknown[] = [];
    render(
      <LearnScreen
        view={viewWith(unfinishedFirst)}
        learn={unfinishedFirst}
        send={async (command) => {
          sent.push(command);
          return null;
        }}
      />,
    );

    await userEvent.setup().click(screen.getByRole("button", { name: "Next lesson →" }));

    expect(sent).toEqual([{ type: "openLesson", ideaId: "i2" }]);
  });

  it("isn't offered when the open Lesson's idea is the only one left", () => {
    const onlyFirstLeft: LearnProgress = {
      ...unfinishedFirst,
      lessons: [lesson(2, "i2", true), lesson(1, "i1", false)],
    };
    render(<LearnScreen view={viewWith(onlyFirstLeft)} learn={onlyFirstLeft} send={send} ideaId="i1" />);

    expect(screen.queryByRole("button", { name: "Next lesson →" })).toBeNull();
  });
});

describe("the Learn screen in Chinese", () => {
  it("labels the Key ideas, the open Lesson, its footer and the side panels in Chinese", async () => {
    const user = renderLearnInChinese({
      stage: "active",
      sdkSessionId: "c1",
      lessons: [lesson(1, "i1", true), lesson(2, "i2", false)],
      sideQuestions: [],
    });

    expect(screen.getByRole("heading", { name: "关键概念 1/2 已完成" })).toBeTruthy();
    expect(screen.getByLabelText("本课已完成")).toBeTruthy();
    expect(screen.getByText("基于：")).toBeTruthy();
    expect(screen.getByText("✚ 根据你的提问补充")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "例子" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "小结" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "测验" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "以网页打开" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🔥 就这一课考问我" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "给 Claude 的备注" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "术语表" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "↻ 重新生成这一课" }));
    expect(screen.getByText(/在新的对话中按你的备注重写这一课/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "↻ 重新生成" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
  });

  it("offers the next Lesson in Chinese", () => {
    renderLearnInChinese({ stage: "active", sdkSessionId: "c1", lessons: [lesson(1, "i1", false)], sideQuestions: [] });

    expect(screen.getByRole("button", { name: "下一课 →" })).toBeTruthy();
  });

  it("shows the finished card in Chinese, with the reference sheets' Chinese titles", () => {
    renderLearnInChinese({
      stage: "finished",
      sdkSessionId: "c1",
      lessons: [lesson(1, "i1", true), lesson(2, "i2", true)],
      sideQuestions: [],
    });

    expect(screen.getByRole("heading", { name: "🎉 学习完成" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "页面" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "关键概念一览" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "📄 参考表" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🔥 考问我" })).toBeTruthy();
  });
});
