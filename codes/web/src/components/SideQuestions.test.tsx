// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GrillProgress, SessionCommand, SessionView } from "../../../shared/schemas";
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
  render(<SideQuestions view={view} sideQuestions={view.grill?.sideQuestions ?? []} send={send} />);
  return { user: userEvent.setup(), sent, box: screen.getByRole("textbox") as HTMLTextAreaElement };
}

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
