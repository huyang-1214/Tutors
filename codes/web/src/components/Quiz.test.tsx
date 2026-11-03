// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { ComponentProps, ReactElement } from "react";
import type { Lesson, SessionCommand, SessionView } from "../../../shared/schemas";
import { renderInChinese } from "../renderInChinese";
import { Quiz, useQuizRedo } from "./Quiz";

afterEach(cleanup);

// The Quiz holding its own Redo state, as the LessonView would.
function QuizAlone(props: Omit<ComponentProps<typeof Quiz>, "redo">): ReactElement {
  return <Quiz {...props} redo={useQuizRedo()} />;
}

const lesson: Lesson = {
  number: 2,
  kind: "idea",
  ideaIds: ["i1"],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: "0002-why-water-rises.html",
  content: {
    title: "Why water rises",
    whyItMatters: "Why.",
    sections: [{ heading: "H", text: "T", sources: [{ file: "water.pdf" }] }],
    example: { text: "E" },
    recap: ["R"],
    buildsOnIdeaIds: [],
    referenceEntries: [],
  },
  quiz: [
    {
      question: "What lifts water?",
      kind: "single",
      choices: ["Wind", "The sun's heat", "Cold air"],
      correctIndexes: [1],
      explanation: "Heat makes vapour.",
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Sun warms sea", "Rain falls up", "Steam goes up"],
      correctIndexes: [0, 2],
      explanation: "Both happen.",
    },
  ],
};

const answered = (chosen: (number[] | undefined)[]): Lesson => ({
  ...lesson,
  quiz: lesson.quiz.map((question, index) => {
    const chosenIndexes = chosen[index];
    return chosenIndexes === undefined ? question : { ...question, chosenIndexes };
  }),
});

function renderQuiz(shown: Lesson, locked = false) {
  const sent: SessionCommand[] = [];
  const send = async (command: SessionCommand) => {
    sent.push(command);
    return {} as SessionView;
  };
  const view = render(<QuizAlone lesson={shown} glossary={[]} locked={locked} send={send} />);
  const question = (index: number) =>
    screen.getAllByRole("listitem").filter((item) => item.matches(".quiz-question"))[index]!;
  return {
    user: userEvent.setup(),
    sent,
    question,
    rerender: (next: Lesson) => view.rerender(<QuizAlone lesson={next} glossary={[]} locked={locked} send={send} />),
  };
}

describe("the Quiz", () => {
  it("asks a single question with radios and a multiple one with checkboxes, saying to select all that apply", () => {
    const { question } = renderQuiz(lesson);

    expect(within(question(0)).getAllByRole("radio")).toHaveLength(3);
    expect(within(question(1)).getAllByRole("checkbox")).toHaveLength(3);
    expect(question(1).querySelector("p")?.textContent).toBe("Which are true? (select all that apply)");
  });

  it("checks a question only once something is picked, sending the picks", async () => {
    const { user, sent, question } = renderQuiz(lesson);
    const check = within(question(1)).getByRole("button", { name: "Check" }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);

    await user.click(within(question(1)).getByRole("checkbox", { name: "Steam goes up" }));
    await user.click(within(question(1)).getByRole("checkbox", { name: "Sun warms sea" }));
    await user.click(check);

    expect(sent).toEqual([{ type: "answerQuiz", lessonNumber: 2, questionIndex: 1, chosenIndexes: [2, 0] }]);
  });

  it("shows a checked answer locked, with the correct choices marked, the chosen wrong one too, and why", () => {
    const { question } = renderQuiz(answered([[0], [0, 2]]));

    expect(within(question(0)).getByText("✗ Not quite")).toBeTruthy();
    expect(within(question(0)).getByText("Heat makes vapour.")).toBeTruthy();
    const marks = [...question(0).querySelectorAll(".quiz-choice")].map((choice) => choice.className);
    expect(marks).toEqual(["quiz-choice wrong", "quiz-choice correct", "quiz-choice"]);
    expect(
      within(question(0))
        .getAllByRole("radio")
        .every((radio) => (radio as HTMLInputElement).disabled),
    ).toBe(true);
    expect(within(question(1)).getByText("✓ Right")).toBeTruthy();
  });

  it("says the Lesson is done once every question is answered", () => {
    renderQuiz(answered([[1], [0, 2]]));

    expect(
      screen.getByText("✓ Lesson done. Your answers are kept as practice; Grill statuses don't change."),
    ).toBeTruthy();
  });

  it("clears a question on Redo, and the next Check sends the new answer", async () => {
    const { user, sent, question } = renderQuiz(answered([[0]]));

    await user.click(within(question(0)).getByRole("button", { name: "Redo" }));
    expect(within(question(0)).queryByText("✗ Not quite")).toBeNull();
    expect(
      within(question(0))
        .getAllByRole("radio")
        .some((radio) => (radio as HTMLInputElement).checked),
    ).toBe(false);
    await user.click(within(question(0)).getByRole("radio", { name: "The sun's heat" }));
    await user.click(within(question(0)).getByRole("button", { name: "Check" }));

    expect(sent).toEqual([{ type: "answerQuiz", lessonNumber: 2, questionIndex: 0, chosenIndexes: [1] }]);
  });

  it("doesn't say the Lesson is done while a question is redone, and does again once it is checked", async () => {
    const lessonDone = "✓ Lesson done. Your answers are kept as practice; Grill statuses don't change.";
    const { user, question, rerender } = renderQuiz(answered([[1], [0, 2]]));

    await user.click(within(question(0)).getByRole("button", { name: "Redo" }));
    expect(screen.queryByText(lessonDone)).toBeNull();

    await user.click(within(question(0)).getByRole("radio", { name: "Wind" }));
    await user.click(within(question(0)).getByRole("button", { name: "Check" }));
    rerender(answered([[0], [0, 2]]));
    expect(screen.getByText(lessonDone)).toBeTruthy();
    expect(within(question(0)).getByText("✗ Not quite")).toBeTruthy();
  });

  it("is in Chinese with 中文 selected, a right and a wrong answer checked", () => {
    renderInChinese(<QuizAlone lesson={answered([[0], [0, 2]])} glossary={[]} locked={false} send={async () => null} />);
    const question = (index: number) =>
      screen.getAllByRole("listitem").filter((item) => item.matches(".quiz-question"))[index]!;

    expect(screen.getByRole("heading", { name: "测验" })).toBeTruthy();
    expect(within(question(0)).getByText("✗ 不太对")).toBeTruthy();
    expect(within(question(1)).getByText("✓ 正确")).toBeTruthy();
    expect(question(1).querySelector("p")?.textContent).toBe("Which are true?（多选，选出所有正确项）");
    expect(within(question(0)).getByRole("button", { name: "重做" })).toBeTruthy();
    expect(screen.getByText("✓ 本课已完成。你的答案作为练习保留，不会改变考问中的状态。")).toBeTruthy();
  });

  it("asks to check in Chinese before an answer is checked", () => {
    renderInChinese(<QuizAlone lesson={lesson} glossary={[]} locked={false} send={async () => null} />);

    expect(screen.getAllByRole("button", { name: "核对" })).toHaveLength(2);
  });

  it("can't be answered or redone while locked", () => {
    const { question } = renderQuiz(answered([[0]]), true);

    expect((within(question(0)).getByRole("button", { name: "Redo" }) as HTMLButtonElement).disabled).toBe(true);
    expect(
      within(question(1))
        .getAllByRole("checkbox")
        .every((box) => (box as HTMLInputElement).disabled),
    ).toBe(true);
  });
});
