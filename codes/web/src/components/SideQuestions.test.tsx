// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GrillProgress, SessionCommand, SessionView } from "../../../shared/schemas";
import { LanguageProvider } from "../language";
import { SideQuestions } from "./SideQuestions";

afterEach(cleanup);

function viewWith(sideQuestions: GrillProgress["sideQuestions"], busy: SessionView["busy"] = null): SessionView {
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
      ideas: [],
      glossary: [],
      notes: [],
    },
    grill: { stage: "active", sdkSessionId: "c1", ideaProgress: [], rounds: [], sideQuestions },
    learn: null,
    busy,
    error: null,
  };
}

const failed = (view: SessionView): SessionView => ({
  ...view,
  error: { command: { type: "sideQuestion", question: "Why?" }, message: "Claude failed." },
});

// `reply` turns the view on screen into the one the server sends back, or null when it didn't respond.
function renderAsk(view: SessionView, reply: (view: SessionView) => SessionView | null = (shown) => shown) {
  const sent: SessionCommand[] = [];
  const send = vi.fn(async (command: SessionCommand) => {
    sent.push(command);
    return reply(view);
  });
  render(
    <SideQuestions
      mode="grill"
      view={view}
      sideQuestions={view.grill?.sideQuestions ?? []}
      sdkSessionId={view.grill?.sdkSessionId}
      send={send}
    />,
  );
  return { user: userEvent.setup(), sent, box: screen.getByRole("textbox") as HTMLTextAreaElement };
}

// The Learn panel, with the Lesson open when the learner asks.
function renderLearnAsk(sideQuestions: GrillProgress["sideQuestions"], lessonNumber?: number) {
  const sent: SessionCommand[] = [];
  const view = { ...viewWith([]), learn: { stage: "active" as const, sdkSessionId: "c2", lessons: [], sideQuestions } };
  render(
    <SideQuestions
      mode="learn"
      view={view}
      sideQuestions={sideQuestions}
      sdkSessionId="c2"
      lessonNumber={lessonNumber}
      send={async (command) => {
        sent.push(command);
        return view;
      }}
      actions={(index) => <button type="button">action {index}</button>}
    />,
  );
  return { user: userEvent.setup(), sent, box: screen.getByRole("textbox") as HTMLTextAreaElement };
}

describe("Ask Claude in Learn", () => {
  it("sends Learn's commands, naming the open Lesson", async () => {
    const { user, sent, box } = renderLearnAsk([{ question: "Why?", answer: "Because." }], 3);

    await user.type(box, "What is vapour?{Enter}");
    await user.click(screen.getByRole("button", { name: "Say that again, simpler" }));
    await user.click(screen.getByRole("button", { name: "🗜 Compact" }));
    await user.click(screen.getByRole("button", { name: "🧹 Clear" }));
    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(sent).toEqual([
      { type: "learnSideQuestion", question: "What is vapour?", lessonNumber: 3 },
      { type: "learnSimplify", target: { kind: "sideAnswer", sideQuestionIndex: 0 } },
      { type: "learnCompact" },
      { type: "learnClearSideQuestions" },
    ]);
  });

  it("adds the Mode's own buttons under each answer, named by its place oldest first", () => {
    renderLearnAsk([
      { question: "First?", answer: "One." },
      { question: "Second?", answer: "Two." },
    ]);

    expect(screen.getAllByRole("button", { name: /^action/ }).map((button) => button.textContent)).toEqual([
      "action 1",
      "action 0",
    ]);
  });
});

describe("the Ask box", () => {
  it("sends on Enter and clears once Claude has answered", async () => {
    const { user, sent, box } = renderAsk(viewWith([]));

    await user.type(box, "Why does it rain?{Enter}");

    expect(sent).toEqual([{ type: "sideQuestion", question: "Why does it rain?" }]);
    expect(box.value).toBe("");
  });

  it("adds a line on Shift+Enter, and sends with Ask", async () => {
    const { user, sent, box } = renderAsk(viewWith([]));

    await user.type(box, "Why{Shift>}{Enter}{/Shift}rain?");
    expect(sent).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(sent).toEqual([{ type: "sideQuestion", question: "Why\nrain?" }]);
  });

  it.each([
    ["Claude failed", failed],
    ["the server didn't respond", () => null],
  ])("keeps the question when %s", async (_, reply) => {
    const { user, box } = renderAsk(viewWith([]), reply);

    await user.type(box, "Why?{Enter}");

    expect(box.value).toBe("Why?");
  });

  it("sends nothing while Claude is busy, and says when it is answering", async () => {
    const { user, sent, box } = renderAsk(
      viewWith([], { command: { type: "sideQuestion", question: "Earlier?" }, message: "Asking Claude…" }),
    );

    await user.type(box, "Why?{Enter}");

    expect(sent).toEqual([]);
    expect((screen.getByRole("button", { name: "Ask" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("⏳ Asking Claude…")).toBeTruthy();
  });

  it("lists answers newest first, marking a Hint and linking a location", () => {
    renderAsk(
      viewWith([
        { question: "First?", answer: "The first answer.", location: { file: "water.pdf", page: 2 }, isHint: false },
        { question: "Second?", answer: "A nudge.", isHint: true },
      ]),
    );

    const answers = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(answers).toEqual([
      "🙋 Second?(A hint, since it's about an open question) A nudge.Say that again, simpler",
      "🙋 First?The first answer. 📄 water, p.2Say that again, simpler",
    ]);
  });
});

describe("Clear and Compact", () => {
  const two: GrillProgress["sideQuestions"] = [
    { question: "First?", answer: "The first answer.", isHint: false },
    { question: "Second?", answer: "The second answer.", isHint: false },
  ];
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("clears every answer only once the learner confirms how many go", async () => {
    const { user, sent } = renderAsk(viewWith(two));

    await user.click(button("🧹 Clear"));
    expect(screen.getByText("Clear 2 answers?")).toBeTruthy();
    expect(sent).toEqual([]);
    await user.click(button("Clear"));

    expect(sent).toEqual([{ type: "clearSideQuestions" }]);
    expect(screen.queryByText("Clear 2 answers?")).toBeNull();
  });

  it("keeps the answers when the learner cancels", async () => {
    const { user, sent } = renderAsk(viewWith(two));

    await user.click(button("🧹 Clear"));
    await user.click(button("Cancel"));

    expect(sent).toEqual([]);
    expect(screen.queryByText("Clear 2 answers?")).toBeNull();
    expect(button("🧹 Clear").title).toBe(
      "Remove every answer from this panel. Claude's memory of them stays; Compact shrinks that.",
    );
  });

  it("offers Clear only when there are answers, and neither while Claude is busy", () => {
    renderAsk(viewWith([]));
    expect(button("🧹 Clear").disabled).toBe(true);
    expect(button("🗜 Compact").disabled).toBe(false);
    cleanup();

    renderAsk(viewWith(two, { command: { type: "sideQuestion", question: "Why?" }, message: "Asking Claude…" }));
    expect(button("🧹 Clear").disabled).toBe(true);
    expect(button("🗜 Compact").disabled).toBe(true);
  });

  it("compacts Grill's conversation and says so meanwhile", async () => {
    const { user, sent } = renderAsk(viewWith(two));
    await user.click(button("🗜 Compact"));
    expect(sent).toEqual([{ type: "compact" }]);
    cleanup();

    renderAsk(viewWith(two, { command: { type: "compact" }, message: "Compacting Claude's memory of this Grill…" }));
    expect(screen.getByText("⏳ Compacting Claude's memory…")).toBeTruthy();
  });

  it("offers no Compact before Grill has a Claude conversation", () => {
    const view = viewWith([]);
    renderAsk({ ...view, grill: { ...view.grill!, sdkSessionId: undefined } });

    expect(button("🗜 Compact").disabled).toBe(true);
  });
});

describe("Say that again, simpler, on answers", () => {
  it("asks for the answer at its place in Grill's list, though the newest is shown first", async () => {
    const { user, sent } = renderAsk(
      viewWith([
        { question: "First?", answer: "The first answer.", isHint: false },
        { question: "Second?", answer: "The second answer.", isHint: false },
      ]),
    );

    const [newest] = screen.getAllByRole("button", { name: "Say that again, simpler" });
    await user.click(newest!);

    expect(sent).toEqual([{ type: "simplify", target: { kind: "sideAnswer", sideQuestionIndex: 1 } }]);
  });

  it("shows the simpler version under its answer, and simplifying under the one Claude works on", () => {
    renderAsk(
      viewWith(
        [
          { question: "First?", answer: "The first answer.", isHint: false, simpler: "Put simply." },
          { question: "Second?", answer: "The second answer.", isHint: false },
        ],
        {
          command: { type: "simplify", target: { kind: "sideAnswer", sideQuestionIndex: 1 } },
          message: "Simplifying…",
        },
      ),
    );

    const answers = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(answers).toEqual([
      "🙋 Second?The second answer.⏳ Simplifying…",
      "🙋 First?The first answer.💬 Put simply.",
    ]);
  });
});

describe("Ask Claude in Chinese", () => {
  it("shows its labels, a Hint answer and the clear confirm in Chinese", async () => {
    const view = viewWith([
      { question: "Why?", answer: "Think about the sun.", isHint: true, location: { file: "water.pdf", page: 2 } },
    ]);
    render(
      <LanguageProvider initial="zh">
        <SideQuestions
          mode="grill"
          view={view}
          sideQuestions={view.grill!.sideQuestions}
          sdkSessionId="c1"
          send={async () => view}
        />
      </LanguageProvider>,
    );
    const user = userEvent.setup();

    expect(screen.getByRole("heading", { name: "问 Claude" })).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).placeholder).toBe(
      "向 Claude 提问关于文档的问题（不影响你的进度）。按 Enter 发送，Shift+Enter 换行…",
    );
    expect(screen.getByRole("button", { name: "提问" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "🗜 压缩" })).toBeTruthy();
    expect(screen.getByText(/^（这是提示，因为问的是一道还没答完的题）/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "📄 water，第 2 页" }).title).toBe("打开出处");
    expect(screen.getByRole("button", { name: "说得再简单点" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "🧹 清空" }));
    expect(screen.getByText("清空 1 条回答？")).toBeTruthy();
    expect(screen.getByRole("button", { name: "取消" })).toBeTruthy();
  });
});
