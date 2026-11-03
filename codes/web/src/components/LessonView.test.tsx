// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { LearnProgress, Lesson, Session, SessionCommand, SessionView, Visual } from "../../../shared/schemas";
import type { LiveSession } from "../useSession";
import { renderInChinese } from "../renderInChinese";
import { LessonView } from "./LessonView";

afterEach(cleanup);

const session: Session = {
  id: "Savings",
  title: "Savings",
  createdAt: "2026-10-25T10:00:00.000Z",
  updatedAt: "2026-10-25T10:00:00.000Z",
  model: "claude-opus-5-5",
  directions: "",
  files: [
    { name: "interest.pdf", type: "pdf", path: "docs/interest.pdf", sha256: "a".repeat(64) },
    { name: "rates.md", type: "md", path: "docs/rates.md", sha256: "a".repeat(64) },
  ],
  ideas: [{ id: "i1", title: "Interest", description: "", sources: [] }],
  glossary: [{ term: "principal", definition: "The money you start with." }],
  notes: [],
};

const table: Visual = {
  kind: "table",
  columns: ["Kind", "After 10 years"],
  rows: [
    ["Simple", "£1,500"],
    ["Compound on the principal", "£1,628.89"],
  ],
  summary: "Compound interest ends higher.",
  sources: [{ file: "interest.pdf", page: 3 }],
};

const chart: Visual = {
  kind: "chart",
  chartKind: "line",
  xLabel: "Year",
  yLabel: "Amount (£)",
  xValues: [0, 5, 10],
  series: [
    { name: "Simple", values: [1000, 1250, 1500] },
    { name: "Compound", values: [1000, 1276.28, 1628.89] },
  ],
  summary: "The gap widens every year.",
  sources: [{ file: "rates.md" }],
  workedOutFrom: "A = P(1 + r)^t, r = 5%",
};

const diagram: Visual = {
  kind: "diagram",
  steps: [{ label: "Save" }, { label: "Earn interest" }, { label: "Add it on" }],
  loops: true,
  summary: "Interest is added and then earns more.",
  sources: [{ file: "interest.pdf", page: 5 }],
};

const lessonWith = (visuals: { first?: Visual; second?: Visual; example?: Visual }): Lesson => ({
  number: 1,
  kind: "idea",
  ideaIds: ["i1"],
  createdAt: "2026-10-25T10:00:00.000Z",
  fileName: "0001-lesson-i1.html",
  content: {
    title: "Interest",
    whyItMatters: "It adds up.",
    sections: [
      {
        heading: "Two kinds",
        text: "Simple and compound.",
        sources: [{ file: "interest.pdf", page: 2 }],
        visual: visuals.first,
      },
      { heading: "How it grows", text: "It goes round.", sources: [], visual: visuals.second },
    ],
    example: { text: "Ten years of savings.", visual: visuals.example },
    recap: ["Compound grows faster."],
    buildsOnIdeaIds: [],
    referenceEntries: [],
  },
  quiz: [],
});

const learnWith = (lesson: Lesson): LearnProgress => ({ stage: "active", lessons: [lesson], sideQuestions: [] });

const send = async () => null;

function lessonView(lesson: Lesson, given: { busy?: boolean; send?: LiveSession["send"] } = {}) {
  return (
    <LessonView
      session={session}
      learn={learnWith(lesson)}
      lesson={lesson}
      onOpenIdea={() => {}}
      busy={given.busy ?? false}
      send={given.send ?? send}
    />
  );
}

const sectionNamed = (heading: string) => {
  const section = screen.getByRole("heading", { name: heading }).closest("section");
  if (section === null) throw new Error(`no section ${heading}`);
  return section;
};

describe("a Visual in a Lesson", () => {
  it("shows a section's table after its text and citations, with its summary and its own citation", () => {
    render(lessonView(lessonWith({ first: table })));
    const section = sectionNamed("Two kinds");

    const shown = within(section).getByRole("table");
    expect(
      within(shown)
        .getAllByRole("columnheader")
        .map(({ textContent }) => textContent),
    ).toEqual(["Kind", "After 10 years"]);
    expect(within(shown).getByRole("cell", { name: "£1,628.89" })).toBeTruthy();
    expect(within(shown).getByText("principal").closest("abbr")?.className).toBe("glossary-term");
    expect(within(section).getByText("Compound interest ends higher.")).toBeTruthy();
    const citations = within(section)
      .getAllByRole("button")
      .map(({ textContent }) => textContent);
    expect(citations).toEqual(["📄 interest, p.2", "📄 interest, p.3"]);
    const text = within(section).getByText("Simple and compound.");
    const figure = section.querySelector("figure");
    expect(text.compareDocumentPosition(figure as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the Example's chart, labelled by its summary, with its numbers folded away and how they were worked out", () => {
    render(lessonView(lessonWith({ example: chart })));
    const example = sectionNamed("Example");

    expect(within(example).getByRole("img", { name: "The gap widens every year." })).toBeTruthy();
    const numbers = within(example).getByText("Show the numbers").closest("details");
    expect(numbers?.open).toBe(false);
    expect(within(numbers as HTMLElement).getByRole("cell", { name: "1,628.89" })).toBeTruthy();
    expect(within(example).getByText(/^Worked out from:/).textContent).toBe("Worked out from: A = P(1 + r)^t, r = 5%");
    expect(within(example).getByRole("button", { name: "📄 rates" })).toBeTruthy();
  });

  it("shows a diagram labelled by its summary", () => {
    render(lessonView(lessonWith({ second: diagram })));
    const section = sectionNamed("How it grows");

    expect(within(section).getByRole("img", { name: "Interest is added and then earns more." })).toBeTruthy();
    expect(within(section).getByRole("button", { name: "📄 interest, p.5" })).toBeTruthy();
  });

  it("shows nothing more for a Lesson with no Visual", () => {
    const { container } = render(lessonView(lessonWith({})));

    expect(container.querySelector("figure")).toBeNull();
  });
});

describe("a Visual in a Lesson in Chinese", () => {
  it("has its fixed text and citations in Chinese, and its numbers as given", () => {
    renderInChinese(lessonView(lessonWith({ first: table, example: chart })));
    const example = sectionNamed("例子");

    expect(within(example).getByText("显示数据")).toBeTruthy();
    expect(within(example).getByText(/^计算依据：/)).toBeTruthy();
    expect(within(example).getByRole("cell", { name: "1,628.89" })).toBeTruthy();
    expect(within(sectionNamed("Two kinds")).getByRole("button", { name: "📄 interest，第 3 页" })).toBeTruthy();
  });
});

describe("Redo quiz, at the top of a Lesson", () => {
  const question = (text: string, correct: number, chosenIndexes?: number[]) => ({
    question: text,
    kind: "single" as const,
    choices: ["A", "B", "C"],
    correctIndexes: [correct],
    explanation: `Because of ${text}.`,
    ...(chosenIndexes === undefined ? {} : { chosenIndexes }),
  });
  const withQuiz = (chosen: (number[] | undefined)[]): Lesson => ({
    ...lessonWith({}),
    quiz: [question("First?", 0, chosen[0]), question("Second?", 1, chosen[1]), question("Third?", 2, chosen[2])],
  });
  const quizQuestions = () => [...document.querySelectorAll<HTMLElement>(".quiz-question")];
  const scrolledTo: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledTo.push(this);
  };

  it("isn't shown before any question is checked", () => {
    render(lessonView(withQuiz([])));

    expect(screen.queryByRole("button", { name: "↺ Redo quiz" })).toBeNull();
  });

  it("shows the score so far above the Lesson's title", () => {
    render(lessonView(withQuiz([[0], [2]])));

    const score = screen.getByText("Quiz: 1 of 3 right");
    const title = screen.getByRole("heading", { name: "Interest" });
    expect(score.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("clears every question at once and goes down to the Quiz, the score counting only the answers on show", async () => {
    const user = userEvent.setup();
    const sent: SessionCommand[] = [];
    const lesson = withQuiz([[0], [2], [2]]);
    render(lessonView(lesson, { send: async (command) => (sent.push(command), {}) as SessionView }));
    expect(screen.queryAllByRole("button", { name: "Check" })).toHaveLength(0);

    scrolledTo.length = 0;
    await user.click(screen.getByRole("button", { name: "↺ Redo quiz" }));

    expect(screen.getAllByRole("button", { name: "Check" })).toHaveLength(3);
    expect(screen.queryByText("✓ Right")).toBeNull();
    for (const item of quizQuestions()) {
      expect(
        within(item)
          .getAllByRole("radio")
          .some((radio) => (radio as HTMLInputElement).checked),
      ).toBe(false);
    }
    expect(scrolledTo).toHaveLength(1);
    expect(scrolledTo[0]?.querySelector(".quiz")).not.toBeNull();
    expect(screen.getByText("Quiz: 0 of 3 right")).toBeTruthy();
    expect(screen.queryByText(/Lesson done/)).toBeNull();
    expect(screen.getByRole("button", { name: "↺ Redo quiz" })).toBeTruthy();
    expect(sent).toEqual([]);

    await user.click(within(quizQuestions()[1]!).getByRole("radio", { name: "B" }));
    await user.click(within(quizQuestions()[1]!).getByRole("button", { name: "Check" }));
    expect(sent).toEqual([{ type: "answerQuiz", lessonNumber: 1, questionIndex: 1, chosenIndexes: [1] }]);
  });

  it("counts a question again once it is checked after Redo quiz", async () => {
    const user = userEvent.setup();
    const view = render(lessonView(withQuiz([[0], [2], [2]]), { send: async () => ({}) as SessionView }));
    await user.click(screen.getByRole("button", { name: "↺ Redo quiz" }));

    await user.click(within(quizQuestions()[1]!).getByRole("radio", { name: "B" }));
    await user.click(within(quizQuestions()[1]!).getByRole("button", { name: "Check" }));
    view.rerender(lessonView(withQuiz([[0], [1], [2]])));

    expect(screen.getByText("Quiz: 1 of 3 right")).toBeTruthy();
    expect(within(quizQuestions()[1]!).getByText("✓ Right")).toBeTruthy();
    expect(within(quizQuestions()[0]!).getByRole("button", { name: "Check" })).toBeTruthy();
  });

  it("is disabled while Claude is busy", () => {
    render(lessonView(withQuiz([[0]]), { busy: true }));

    expect((screen.getByRole("button", { name: "↺ Redo quiz" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("speaks Chinese", () => {
    renderInChinese(lessonView(withQuiz([[0], [2]])));

    expect(screen.getByText("测验：共 3 题，答对 1 题")).toBeTruthy();
    expect(screen.getByRole("button", { name: "↺ 重做测验" })).toBeTruthy();
  });
});
