// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GrillProgress, SessionCommand, SessionView } from "../../../shared/schemas";
import { StartOverButton } from "./StartOverDialog";

afterEach(cleanup);

const atBriefing: GrillProgress = {
  stage: "briefing",
  sdkSessionId: "c1",
  ideaProgress: [],
  rounds: [],
  sideQuestions: [],
};

function viewWith(grill: GrillProgress | null, busy: SessionView["busy"] = null): SessionView {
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
    grill,
    learn: null,
    translation: null,
    busy,
    error: null,
  };
}

const inRound: GrillProgress = {
  ...atBriefing,
  stage: "active",
  ideaProgress: [{ ideaId: "i1", status: "unseen", level: 1 }],
  rounds: [
    {
      number: 1,
      kind: "normal",
      questions: [{ id: "r1q1", text: "Q?", ideaIds: ["i1"], level: 1, hints: [], gaveUp: false }],
    },
  ],
};

function renderButton(view: SessionView) {
  const sent: SessionCommand[] = [];
  const send = vi.fn(async (command: SessionCommand) => {
    sent.push(command);
    return view;
  });
  render(<StartOverButton view={view} send={send} />);
  return { user: userEvent.setup(), sent };
}

describe("the Start over button", () => {
  it.each<[string, GrillProgress | null]>([
    ["before Grill has started", null],
    ["at a Briefing with nothing asked", atBriefing],
  ])("isn't shown %s", (_, grill) => {
    renderButton(viewWith(grill));

    expect(screen.queryByRole("button", { name: "↺ Start over" })).toBeNull();
  });

  it.each<[string, GrillProgress]>([
    ["in a Round", inRound],
    [
      "at a Briefing with a Side question asked",
      { ...atBriefing, sideQuestions: [{ question: "Why?", answer: "So." }] },
    ],
  ])("is shown %s", (_, grill) => {
    renderButton(viewWith(grill));

    expect(screen.getByRole("button", { name: "↺ Start over" })).not.toBeNull();
  });
});

describe("the Start over dialog", () => {
  it("says what is kept and deleted, with Cancel focused", async () => {
    const { user } = renderButton(viewWith(inRound));

    await user.click(screen.getByRole("button", { name: "↺ Start over" }));

    const dialog = screen.getByRole("dialog", { name: "↺ Start Grill over?" });
    expect([...dialog.querySelectorAll("p")].map(({ textContent }) => textContent)).toEqual([
      "Kept: documents, directions, key ideas and glossary, and everything in Learn.",
      "Deleted: every round, answer, hint, verdict and Side question, the summary (summary.md) and the Claude conversation. Every key idea goes back to unseen, Warm-up.",
      "Same session and folder; you go back to the Briefing without a new Claude call. To keep this progress, use ⧉ Copy as new session instead.",
    ]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("sends startOver once confirmed, even while Claude is working, and closes", async () => {
    const { user, sent } = renderButton(
      viewWith(inRound, { command: { type: "answer", questionId: "r1q1", answer: "Rain." }, message: "Grading…" }),
    );

    await user.click(screen.getByRole("button", { name: "↺ Start over" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "↺ Start over" }));

    expect(sent).toEqual([{ type: "startOver" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>]>([
    ["Cancel", (user) => user.click(screen.getByRole("button", { name: "Cancel" }))],
    ["Escape", (user) => user.keyboard("{Escape}")],
    ["a click outside", (user) => user.click(screen.getByRole("dialog").parentElement as HTMLElement)],
  ])("closes on %s without sending anything", async (_, cancel) => {
    const { user, sent } = renderButton(viewWith(inRound));
    await user.click(screen.getByRole("button", { name: "↺ Start over" }));

    await cancel(user);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe("Learn's Start over", () => {
  const learnView = (learn: SessionView["learn"]): SessionView => ({ ...viewWith(inRound), learn });
  const active: NonNullable<SessionView["learn"]> = {
    stage: "active",
    sdkSessionId: "c2",
    lessons: [],
    sideQuestions: [],
  };

  it("isn't shown while Learn is at its Briefing with nothing asked, whatever Grill has", () => {
    render(<StartOverButton mode="learn" view={learnView({ ...active, stage: "briefing" })} send={async () => null} />);

    expect(screen.queryByRole("button", { name: "↺ Start over" })).toBeNull();
  });

  it("says what Learn's Start over keeps and deletes, and sends learnStartOver", async () => {
    const sent: SessionCommand[] = [];
    render(
      <StartOverButton
        mode="learn"
        view={learnView(active)}
        send={async (command) => {
          sent.push(command);
          return null;
        }}
      />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "↺ Start over" }));
    const dialog = screen.getByRole("dialog", { name: "↺ Start Learn over?" });
    expect([...dialog.querySelectorAll("p")].map(({ textContent }) => textContent)).toEqual([
      "Kept: documents, directions, key ideas, glossary and your notes for Claude, and everything in Grill.",
      "Deleted: every lesson and its file, your quiz answers, the reference sheets, the Side questions and Learn's Claude conversation.",
      "Same session and folder; you go back to the Briefing without a new Claude call. To keep this progress, use ⧉ Copy as new session instead.",
    ]);
    await user.click(within(dialog).getByRole("button", { name: "↺ Start over" }));

    expect(sent).toEqual([{ type: "learnStartOver" }]);
  });
});
