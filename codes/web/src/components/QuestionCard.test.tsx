// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { Question, Session, SessionCommand, SessionView, Verdict } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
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

describe("a choice Question", () => {
  const quote = { text: "The sun heats the sea and water rises as vapour.", location: { file: "water.pdf", page: 1 } };
  // As a Session view sends an open choice Question: without its right options, explanation and quote.
  const openSingle: Question = { ...open, format: "single", choices: ["Wind", "The sun", "The moon", "Salt"] };
  const openMultiple: Question = {
    ...open,
    format: "multiple",
    choices: ["Heat from the sun", "Salt in the sea", "Warm air", "$T_0$ below zero"],
  };
  const explanation = "The sun's heat turns sea water into vapour.";
  const answered = (question: Question, picked: number[], correctIndexes: number[], verdict: Verdict): Question => ({
    ...question,
    correctIndexes,
    explanation,
    quote,
    picked,
    verdicts: [{ ideaId: "i1", verdict }],
    feedback: explanation,
  });

  const options = () => screen.getByRole("group");
  const marksOf = () =>
    within(options())
      .getAllByRole("listitem")
      .map((item) => [item.className, item.textContent]);
  const submit = () => screen.getByRole("button", { name: "Submit" }) as HTMLButtonElement;

  it("asks a Single choice with a radio per option, sending the one picked", async () => {
    const { user, sent } = renderCard(openSingle);

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("group", { name: "Single choice" })).toBeTruthy();
    expect(within(options()).getAllByRole("radio")).toHaveLength(4);
    expect(submit().disabled).toBe(true);
    await user.click(screen.getByRole("radio", { name: "Wind" }));
    await user.click(screen.getByRole("radio", { name: "The sun" }));
    await user.click(submit());

    expect(sent).toEqual([{ type: "answer", questionId: "r1q1", picked: [1] }]);
  });

  it("asks a Multiple choice with a checkbox per option, saying to pick all that apply, maths shown", async () => {
    const { user, sent } = renderCard(openMultiple);

    expect(screen.getByRole("group", { name: "Multiple choice · Pick all that apply" })).toBeTruthy();
    expect(within(options()).getAllByRole("checkbox")).toHaveLength(4);
    expect(options().querySelector(".katex")).not.toBeNull();
    // By label text: jsdom can't work out the accessible name of the option with maths.
    await user.click(screen.getByLabelText("Warm air"));
    await user.click(screen.getByLabelText("Salt in the sea"));
    await user.click(screen.getByLabelText("Salt in the sea"));
    await user.click(screen.getByLabelText("Heat from the sun"));
    expect(submit().disabled).toBe(false);
    await user.click(submit());

    expect(sent).toEqual([{ type: "answer", questionId: "r1q1", picked: [0, 2] }]);
  });

  it("offers a Hint and I don't know, showing the Hint being written", async () => {
    const { user, sent } = renderCard(openSingle);

    await user.click(screen.getByRole("button", { name: "Hint (3 left)" }));
    await user.click(screen.getByRole("button", { name: "I don't know" }));
    expect(sent).toEqual([
      { type: "hint", questionId: "r1q1" },
      { type: "giveUp", questionId: "r1q1" },
    ]);
    cleanup();

    renderCard(openSingle, { command: { type: "hint", questionId: "r1q1" }, message: "Writing a hint…" });
    expect(screen.getByText("⏳ Writing a hint…")).toBeTruthy();
    expect(within(options()).getAllByRole("radio")).toHaveLength(4);
  });

  it("once answered, marks the pick wrong and the right option, then the Verdict, explanation and quote", async () => {
    const { user, sent } = renderCard(answered(openSingle, [3], [1], "wrong"));

    expect(marksOf()).toEqual([
      ["quiz-choice", " Wind"],
      ["quiz-choice correct", " The sun Right answer"],
      ["quiz-choice", " The moon"],
      ["quiz-choice wrong", " Salt ✗"],
    ]);
    expect(screen.getByRole("img", { name: "Wrong pick" })).toBeTruthy();
    expect((screen.getByRole("radio", { name: /Salt/ }) as HTMLInputElement).checked).toBe(true);
    expect(
      within(options())
        .getAllByRole("radio")
        .every((radio) => (radio as HTMLInputElement).disabled),
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    expect(screen.getByText("Not quite")).toBeTruthy();
    expect(screen.getByText(explanation)).toBeTruthy();
    expect(screen.getByText("The sun heats the sea and water rises as vapour.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /water.*1/ })).toBeTruthy();
    await user.click(simplerButton()!);
    expect(sent).toEqual([simplifyFeedback]);
  });

  it("once answered, marks each right pick and a right option missed", () => {
    renderCard(answered(openMultiple, [0], [0, 2], "partial"));

    expect(marksOf()).toEqual([
      ["quiz-choice correct", " Heat from the sun ✓ Right answer"],
      ["quiz-choice", " Salt in the sea"],
      ["quiz-choice correct", " Warm air Right answer"],
      ["quiz-choice", expect.stringContaining("below zero") as string],
    ]);
    expect(screen.getByRole("img", { name: "Right pick" })).toBeTruthy();
    expect(screen.getByText("Partly right")).toBeTruthy();
  });

  it("after I don't know, shows the right options with no picks marked", () => {
    renderCard({
      ...openSingle,
      correctIndexes: [1],
      explanation,
      quote,
      gaveUp: true,
      verdicts: [{ ideaId: "i1", verdict: "gave-up" }],
      feedback: explanation,
    });

    expect(screen.getByText("— I don't know —")).toBeTruthy();
    expect(marksOf()).toEqual([
      ["quiz-choice", " Wind"],
      ["quiz-choice correct", " The sun Right answer"],
      ["quiz-choice", " The moon"],
      ["quiz-choice", " Salt"],
    ]);
    expect(screen.getByText("Gave up")).toBeTruthy();
    expect(screen.getByText(explanation)).toBeTruthy();
  });

  it("is in Chinese with 中文 selected, before and after answering", () => {
    const shown = (question: Question) =>
      renderInChinese(
        <QuestionCard question={question} number={1} session={session} busy={null} send={async () => null} />,
      );

    shown(openMultiple);
    expect(screen.getByRole("group", { name: "多选 · 选出所有正确项" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "提交" })).toBeTruthy();
    cleanup();
    shown(openSingle);
    expect(screen.getByRole("group", { name: "单选" })).toBeTruthy();
    cleanup();

    shown(answered(openMultiple, [0, 1], [0, 2], "wrong"));
    expect(screen.getByRole("img", { name: "选对了" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "选错了" })).toBeTruthy();
    expect(screen.getAllByText("正确答案")).toHaveLength(2);
    expect(screen.getByText("不太对")).toBeTruthy();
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

    expect(location.pathname + location.search).toBe("/sessions/Water%20cycle?idea=i1");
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
