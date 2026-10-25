// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Question, Session, SessionCommand, SessionView } from "../../../shared/schemas";
import { QuestionCard } from "./QuestionCard";

afterEach(cleanup);

const session: Session = {
  id: "Water cycle",
  title: "Water cycle",
  createdAt: "2026-10-24T10:00:00.000Z",
  updatedAt: "2026-10-24T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "",
  files: [{ name: "water.pdf", type: "pdf", path: "docs/water.pdf", sha256: "a".repeat(64) }],
  briefing: { summary: "Water moves between sea, sky and land." },
  ideas: [{ id: "i1", title: "Evaporation", description: "The sun turns sea water into vapour.", sources: [] }],
  glossary: [],
  notes: [],
};

const open: Question = {
  id: "r1q1",
  text: "What does the sun do?",
  ideaIds: ["i1"],
  level: 1,
  hints: [],
  gaveUp: false,
};

const closed: Question = {
  ...open,
  answer: "Rain.",
  verdicts: [{ ideaId: "i1", verdict: "wrong" }],
  feedback: "Evaporation is the sun heating water into vapour.",
};

const simplifyFeedback: SessionCommand = { type: "simplify", target: { kind: "feedback", questionId: "r1q1" } };

function renderCard(question: Question, busy: SessionView["busy"] = null) {
  const sent: SessionCommand[] = [];
  const send = async (command: SessionCommand): Promise<null> => {
    sent.push(command);
    return null;
  };
  render(<QuestionCard question={question} number={1} session={session} busy={busy} send={send} />);
  return { user: userEvent.setup(), sent };
}

// Matches the paragraph whose text, rendered Claude text included, is exactly `text`.
const wholeText = (text: string) => (_: string, element: Element | null) =>
  element?.tagName === "P" && element.textContent === text;

const simplerButton = () => screen.queryByRole("button", { name: "Say that again, simpler" });

describe("Say that again, simpler, on feedback", () => {
  it("is never offered on an open Question", () => {
    renderCard(open);

    expect(simplerButton()).toBeNull();
  });

  it("asks for the feedback of a closed Question to be said again", async () => {
    const { user, sent } = renderCard(closed);

    await user.click(simplerButton()!);

    expect(sent).toEqual([simplifyFeedback]);
  });

  it("says it is simplifying this feedback while Claude works", () => {
    renderCard(closed, { command: simplifyFeedback, message: "Simplifying…" });

    expect(screen.getByText("⏳ Simplifying…")).toBeTruthy();
    expect(simplerButton()).toBeNull();
  });

  it("is disabled while Claude works on something else", () => {
    renderCard(closed, { command: { type: "simplify", target: { kind: "briefing" } }, message: "Simplifying…" });

    expect(screen.queryByText("⏳ Simplifying…")).toBeNull();
    expect((simplerButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the simpler version in place of the button", () => {
    renderCard({ ...closed, simplerFeedback: "The sun warms water until it floats up." });

    expect(screen.getByText(wholeText("💬 The sun warms water until it floats up."))).toBeTruthy();
    expect(simplerButton()).toBeNull();
  });
});

describe("📘 Learn this", () => {
  const twoIdeas: Session = {
    ...session,
    ideas: [...session.ideas, { id: "i2", title: "Clouds", description: "Vapour cools into clouds.", sources: [] }],
  };
  const renderWith = (question: Question, shown: Session = session) =>
    render(<QuestionCard question={question} number={1} session={shown} busy={null} send={async () => null} />);
  const learnThis = () =>
    screen.queryAllByRole("button", { name: /^📘 Learn this/ }).map((button) => button.textContent);

  it("opens the missed idea's Lesson in Learn", async () => {
    renderWith(closed);

    expect(learnThis()).toEqual(["📘 Learn this"]);
    await userEvent.setup().click(screen.getByRole("button", { name: "📘 Learn this" }));

    expect(location.pathname + location.search).toBe("/sessions/Water%20cycle/learn?idea=i1");
    history.replaceState(null, "", "/");
  });

  it("isn't offered on a Question answered correctly without a Hint, nor on an open one", () => {
    renderWith({ ...closed, verdicts: [{ ideaId: "i1", verdict: "correct" }] });
    expect(learnThis()).toEqual([]);
    cleanup();
    renderWith(open);
    expect(learnThis()).toEqual([]);
  });

  it("names each idea not judged correct when the Question tests several", () => {
    renderWith(
      {
        ...closed,
        ideaIds: ["i1", "i2"],
        verdicts: [
          { ideaId: "i1", verdict: "correct" },
          { ideaId: "i2", verdict: "partial" },
        ],
      },
      twoIdeas,
    );

    expect(learnThis()).toEqual(["📘 Learn this: Clouds"]);
  });

  it("offers every idea when the Answer was right only after a Hint", () => {
    renderWith(
      {
        ...closed,
        ideaIds: ["i1", "i2"],
        hints: ["Think of the sun."],
        verdicts: [
          { ideaId: "i1", verdict: "correct" },
          { ideaId: "i2", verdict: "correct" },
        ],
      },
      twoIdeas,
    );

    expect(learnThis()).toEqual(["📘 Learn this: Evaporation", "📘 Learn this: Clouds"]);
  });
});
