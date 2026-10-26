import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  answerEveryQuestion,
  createTestApp,
  lessonVisualLines,
  postSession,
  readView,
  sendCommand,
  type TestApp,
} from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

// A Document read as it is, so its text is the numbers check's.
const interest = {
  name: "interest.txt",
  content: "After ten years, £1,000 at 5% grows to £1,500 with simple interest and £1,628.89 with compound interest.",
};
const source = { file: "interest.txt" };

const table = {
  kind: "table",
  summary: "Compound interest ends ten years well ahead of simple interest.",
  sources: [source],
  columns: ["Interest", "After ten years"],
  rows: [
    ["Simple", "£1,500"],
    ["Compound", "£1,628.89"],
  ],
};

const lessonReply = {
  title: "Interest that grows",
  whyItMatters: "Savings grow faster with compound interest.",
  sections: [
    { heading: "Two kinds of interest", text: "Simple interest is paid on the start only.", sources: [source] },
    { heading: "The gap widens", text: "Compound interest earns interest on interest.", sources: [source] },
  ],
  example: { text: "£1,000 saved for ten years.", source },
  recap: ["Simple grows evenly.", "Compound grows faster."],
  buildsOnIdeaIds: [],
  referenceEntries: [],
  quiz: [
    {
      question: "Which grows faster?",
      kind: "single",
      choices: ["Compound interest", "Simple interest", "Neither one"],
      correctIndexes: [0],
      explanation: "Interest on interest.",
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Compound wins", "Gap widens", "Simple wins"],
      correctIndexes: [0, 1],
      explanation: "Compound ends ahead.",
    },
    {
      question: "What earns interest on interest?",
      kind: "single",
      choices: ["Compound interest", "Simple interest", "Neither one"],
      correctIndexes: [0],
      explanation: "Compound interest is paid on the interest too.",
    },
    {
      question: "Which ends ahead after ten years?",
      kind: "single",
      choices: ["Compound savings", "Simple savings", "Equal savings"],
      correctIndexes: [0],
      explanation: "Compound interest pulls ahead.",
    },
  ],
};

function withSectionVisual(visual: unknown, index = 0) {
  return {
    ...lessonReply,
    sections: lessonReply.sections.map((section, at) => (at === index ? { ...section, visual } : section)),
  };
}

// A rewrite's reply, the section at `index` marked as carrying the answer's point.
function markedAt(reply: ReturnType<typeof withSectionVisual>, index: number) {
  return {
    ...reply,
    sections: reply.sections.map((section, at) => (at === index ? { ...section, addedFromQuestion: true } : section)),
  };
}

async function send(app: TestApp, command: unknown): Promise<Response> {
  const response = await sendCommand(app, "Interest", command);
  await app.whenIdle("Interest");
  return response;
}

// At the Briefing in Learn, on the first `count` of fake Claude's Key ideas.
async function learning(app: TestApp, count = 5): Promise<void> {
  await postSession(app, { name: "Interest", files: [interest], startWith: "learn" });
  await app.whenIdle("Interest");
  if (count < 5) {
    const ideas = (await readView(app, "Interest")).session.ideas.slice(0, count);
    await send(app, { type: "updateBriefing", ideas });
  }
}

const visualLines = lessonVisualLines.join("\n");

describe("the prompts", () => {
  it("say when and how to add a Visual, in the lesson, review lesson and rewrite steps", async () => {
    harness = await createTestApp();
    await learning(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await answer(harness, 1);
    await send(harness, { type: "openLesson" });
    await answer(harness, 2);
    await send(harness, { type: "openReviewLesson" });
    harness.setReply("sideQuestion", () => ({ answer: "Interest is added each year.", isHint: false }));
    await send(harness, { type: "learnSideQuestion", question: "When is interest added?", lessonNumber: 1 });
    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const [first, , rewrite] = harness.runner.requestsFor("lesson");
    const [review] = harness.runner.requestsFor("reviewLesson");
    expect(first?.prompt).toContain(`\n${visualLines}\nGlossary so far: `);
    expect(review?.prompt).toContain(`\n${visualLines}\nGlossary so far: `);
    expect(rewrite?.context.addingAnswerTo).toBe("When is interest added?");
    expect(rewrite?.prompt).toContain(`\n${visualLines}\nGlossary so far: `);
  });
});

describe("a Lesson's Visuals", () => {
  it("are saved with the Lesson when they pass the checks, a worked-out number with its note", async () => {
    harness = await createTestApp();
    await learning(harness);
    const workedOut = {
      kind: "chart",
      summary: "Compound interest grows by more each year.",
      sources: [source],
      workedOutFrom: "A = P(1 + r)^t, P = £1,000, r = 5%",
      chartKind: "bar",
      xLabel: "Years",
      yLabel: "Savings (£)",
      xValues: [1, 2],
      series: [{ name: "Compound", values: [1050, 1102.5] }],
    };
    const reply = { ...withSectionVisual(table), example: { ...lessonReply.example, visual: workedOut } };
    harness.setReply("lesson", () => reply);

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0].visual).toEqual(table);
    expect(lesson.content.sections[1]).not.toHaveProperty("visual");
    expect(lesson.content.example.visual).toEqual(workedOut);
  });

  it("drops a Visual whose numbers aren't in the Document it cites after one fix request, and keeps the Lesson", async () => {
    harness = await createTestApp();
    await learning(harness);
    const chart = {
      kind: "chart",
      summary: "Compound interest pulls ahead of simple interest.",
      sources: [source],
      chartKind: "line",
      xLabel: "Years",
      yLabel: "Savings (£)",
      xValues: [0, 10],
      series: [{ name: "Compound", values: [1000, 1700] }],
    };
    harness.setReply("lesson", () => withSectionVisual(chart, 1));

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: section 2's visual: 1700 isn't in the documents it cites (interest.txt): use their numbers, or say how they were worked out in workedOutFrom.",
    );
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.title).toBe("Interest that grows");
    expect(lesson.content.sections).toEqual(lessonReply.sections);
  });

  it("are named in the one fix request beside the step's own problem, and kept once fixed", async () => {
    harness = await createTestApp();
    await learning(harness);
    const invented = {
      ...table,
      rows: [
        ["Simple", "£1,500"],
        ["Compound", "£1,700"],
      ],
    };
    const [first, ...rest] = lessonReply.quiz;
    const uneven = {
      ...withSectionVisual(invented),
      quiz: [{ ...first, choices: ["Compound interest", "Simple", "Neither one"] }, ...rest],
    };
    harness.setReply("lesson", ({ prompt }) =>
      prompt.includes("Your previous reply was rejected") ? withSectionVisual(table) : uneven,
    );

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: quiz question 1 has choices of 2, 1, 2 words: give every choice the same number of words. " +
        "section 1's visual: £1,700 isn't in the documents it cites (interest.txt)",
    );
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0].visual).toEqual(table);
  });

  it("drop a Visual breaking its schema after one fix request, and keep the Lesson", async () => {
    harness = await createTestApp();
    await learning(harness);
    const long = { ...table, rows: Array.from({ length: 21 }, () => ["Simple", "£1,500"]) };
    harness.setReply("lesson", () => withSectionVisual(long, 1));

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toMatch(/Your previous reply was rejected: section 2's visual: rows: .*20/);
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.title).toBe("Interest that grows");
    expect(lesson.content.sections).toEqual(lessonReply.sections);
  });

  it("drop a Visual citing a file that isn't one of the Session's Documents, after one fix request", async () => {
    harness = await createTestApp();
    await learning(harness);
    const elsewhere = { ...table, sources: [{ file: "rates.pdf", page: 3 }] };
    harness.setReply("lesson", () => withSectionVisual(elsewhere));

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: section 1's visual: rates.pdf isn't a document of this session; cite only interest.txt.",
    );
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections).toEqual(lessonReply.sections);
  });

  it("are held to the checks in a Review lesson too", async () => {
    harness = await createTestApp();
    await learning(harness, 2);
    await send(harness, { type: "learnAcceptBriefing" });
    await answer(harness, 1);
    await send(harness, { type: "openLesson" });
    await answer(harness, 2);
    // The step label runs past six words.
    const diagram = {
      kind: "diagram",
      summary: "Interest is added, then earns interest itself.",
      sources: [source],
      steps: [{ label: "Interest is paid on the savings every year" }, { label: "It joins the savings" }],
      loops: true,
    };
    harness.setReply("reviewLesson", () => reviewReply(diagram));

    await send(harness, { type: "openReviewLesson" });

    const requests = harness.runner.requestsFor("reviewLesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: section 1's visual: step 1's label has 8 words: keep it to 6.",
    );
    const review = (await readView(harness, "Interest")).learn.lessons[2];
    expect(review.kind).toBe("review");
    expect(review.content.sections[0]).not.toHaveProperty("visual");
  });
});

describe("a Lesson on a PDF Document", () => {
  // Its text layer reads "£1,000 saved at 5% a year." and "…simple interest gives £1,500.00 and compound interest
  // £1,628.89." on its two pages.
  const pdf = {
    name: "interest.pdf",
    content: new Uint8Array(readFileSync(join(import.meta.dirname, "..", "ingest", "fixtures", "interest.pdf"))),
  };
  const onPdf = { ...table, sources: [{ file: "interest.pdf", page: 2 }] };

  async function learningFromPdf(app: TestApp): Promise<void> {
    await postSession(app, { name: "Interest", files: [pdf], startWith: "learn" });
    await app.whenIdle("Interest");
  }

  it("keeps a Visual whose numbers are in the PDF's text, reading the PDF once", async () => {
    harness = await createTestApp();
    await learningFromPdf(harness);
    harness.setReply("lesson", () => withSectionVisual(onPdf));

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0].visual).toEqual(onPdf);
    const sha256 = (await readView(harness, "Interest")).session.files[0].sha256;
    expect(readdirSync(harness.folders.cacheDir)).toContain(`${sha256}-pdf-text-v1.txt`);
  });

  it("drops a Visual whose numbers aren't in the PDF's text, after one fix request", async () => {
    harness = await createTestApp();
    await learningFromPdf(harness);
    const invented = {
      ...onPdf,
      rows: [
        ["Simple", "£1,500"],
        ["Compound", "£1,700"],
      ],
    };
    harness.setReply("lesson", () => withSectionVisual(invented));

    await send(harness, { type: "learnAcceptBriefing" });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain(
      "Your previous reply was rejected: section 1's visual: £1,700 isn't in the documents it cites (interest.pdf)",
    );
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0]).not.toHaveProperty("visual");
  });

  it("keeps a Visual citing only a PDF with no text layer, its numbers unchecked", async () => {
    harness = await createTestApp();
    const scan = new Uint8Array(readFileSync(join(import.meta.dirname, "..", "ingest", "fixtures", "scanned.pdf")));
    await postSession(harness, { name: "Interest", files: [{ name: "scan.pdf", content: scan }], startWith: "learn" });
    await harness.whenIdle("Interest");
    const onScan = { ...table, sources: [{ file: "scan.pdf", page: 1 }] };
    harness.setReply("lesson", () => withSectionVisual(onScan));

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0].visual).toEqual(onScan);
  });
});

describe("fake Claude's Lesson", () => {
  it("has one table Visual, in its first section, which passes the checks", async () => {
    harness = await createTestApp();
    await learning(harness);

    await send(harness, { type: "learnAcceptBriefing" });

    expect(harness.runner.requestsFor("lesson")).toHaveLength(1);
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0].visual).toMatchObject({
      kind: "table",
      sources: [{ file: "interest.txt", page: 1 }],
    });
    expect(lesson.content.sections.slice(1).some((section: object) => "visual" in section)).toBe(false);
    expect(lesson.content.example).not.toHaveProperty("visual");
  });
});

describe("Ask Claude about a Lesson whose Visuals were dropped", () => {
  const invented = { ...table, summary: "An invented table.", rows: [["Compound", "£1,700"]] };

  async function askAbout(app: TestApp, lesson: unknown): Promise<string | undefined> {
    await learning(app);
    app.setReply("lesson", () => lesson);
    await send(app, { type: "learnAcceptBriefing" });
    app.setReply("sideQuestion", () => ({ answer: "Interest is added each year.", isHint: false }));
    await send(app, { type: "learnSideQuestion", question: "What does the table show?", lessonNumber: 1 });
    return app.runner.requestsFor("sideQuestion").at(-1)?.prompt;
  }

  it("tells Claude which Visuals the learner sees, by their summaries, and that the others weren't shown", async () => {
    harness = await createTestApp();
    const prompt = await askAbout(harness, {
      ...withSectionVisual(table),
      example: { ...lessonReply.example, visual: invented },
    });

    expect(prompt).toContain(
      "Of the visuals you wrote for lesson 1, the learner sees only these, by their summaries: \"Compound interest ends ten years well ahead of simple interest.\" The others failed the app's checks and weren't shown.\nThe learner asks: ",
    );
  });

  it("tells Claude the learner sees none when every Visual was dropped", async () => {
    harness = await createTestApp();
    const prompt = await askAbout(harness, withSectionVisual(invented));

    expect(prompt).toContain(
      "None of the visuals you wrote for lesson 1 passed the app's checks: the learner sees none of them.\nThe learner asks: ",
    );
  });

  it("says nothing of them once the Lesson is rewritten with every Visual kept", async () => {
    harness = await createTestApp();
    await askAbout(harness, withSectionVisual(invented));
    harness.setReply("lesson", () => markedAt(withSectionVisual(table), 0));
    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    await send(harness, { type: "learnSideQuestion", question: "And now?", lessonNumber: 1 });

    expect(harness.runner.requestsFor("sideQuestion").at(-1)?.prompt).not.toMatch(/visuals you wrote/);
  });

  it("says nothing of Visuals when none was dropped", async () => {
    harness = await createTestApp();
    const prompt = await askAbout(harness, withSectionVisual(table));

    expect(prompt).not.toMatch(/visuals you wrote/);
  });
});

describe("Add to this lesson, with a Visual", () => {
  async function asked(app: TestApp): Promise<void> {
    await learning(app);
    app.setReply("lesson", () => withSectionVisual(table));
    await send(app, { type: "learnAcceptBriefing" });
    app.setReply("sideQuestion", () => ({ answer: "Interest is added each year.", isHint: false }));
    await send(app, { type: "learnSideQuestion", question: "When is interest added?", lessonNumber: 1 });
  }

  it("gives Claude the Lesson's Visuals as data and keeps the one the rewrite keeps", async () => {
    harness = await createTestApp();
    await asked(harness);
    harness.setReply("lesson", () => markedAt(withSectionVisual(table), 1));

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const request = harness.runner.requestsFor("lesson").at(-1);
    expect(request?.prompt).toContain(`"visual":${JSON.stringify(table)}`);
    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(2);
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0].visual).toEqual(table);
    expect(lesson.content.sections[1].addedFromQuestion).toBe(true);
  });

  it("drops a Visual the rewrite broke, after one fix request", async () => {
    harness = await createTestApp();
    await asked(harness);
    const broken = { ...table, rows: [["Simple", "£1,500"], ["Compound"]] };
    harness.setReply("lesson", () => markedAt(withSectionVisual(broken), 0));

    await send(harness, { type: "addAnswerToLesson", lessonNumber: 1, sideQuestionIndex: 0 });

    const requests = harness.runner.requestsFor("lesson");
    expect(requests).toHaveLength(3);
    expect(requests[2]?.prompt).toContain(
      "Your previous reply was rejected: section 1's visual: row 2 has 1 cells; the table has 2 columns.",
    );
    const [lesson] = (await readView(harness, "Interest")).learn.lessons;
    expect(lesson.content.sections[0]).not.toHaveProperty("visual");
    expect(lesson.content.sections[0].addedFromQuestion).toBe(true);
  });
});

function reviewReply(visual: unknown) {
  const both = ["i1", "i2"];
  return {
    ...lessonReply,
    sections: [{ ...lessonReply.sections[0], ideaIds: both, visual }],
    quiz: lessonReply.quiz.map((question) => ({ ...question, ideaIds: both })),
  };
}

const answer = (app: TestApp, lessonNumber: number) => answerEveryQuestion(app, "Interest", lessonNumber);
