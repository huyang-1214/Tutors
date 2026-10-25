import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Language } from "../../shared/schemas";
import { createTestApp, gatedReply, postSession, readView, sendCommand, type TestApp } from "./testApp";

let harness: TestApp | undefined;
afterEach(async () => {
  await harness?.cleanup();
  harness = undefined;
});

const water = { name: "water.pdf", content: "%PDF-1.4 water" };

function setLanguage(app: TestApp, language: Language): Promise<Response> {
  return app.request("/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ language }),
  });
}

async function send(app: TestApp, id: string, command: unknown): Promise<void> {
  expect((await sendCommand(app, id, command)).status).toBe(200);
  await app.whenIdle(id);
}

const briefReply = {
  summary: "Water moves between sea, sky and land.",
  ideas: ["Evaporation", "Condensation", "Rain", "Rivers", "Ice"].map((title, index) => ({
    title,
    description: `What ${title} is.`,
    sources: [{ file: "water.pdf", page: index + 1 }],
  })),
  glossary: [{ term: "Vapour", definition: "Water as a gas.", source: { file: "water.pdf", page: 1 } }],
};

const quote = { text: "Rain runs down to the sea in rivers.", location: { file: "water.pdf", page: 4 } };

// A Grill at Round 1 on fake replies: an Answer starting "Right" is correct, "Half" partial, anything else wrong.
async function grillInRoundOne(app: TestApp): Promise<string> {
  app.setReply("brief", () => briefReply);
  app.setReply("buildRound", (request) => ({
    questions: request.context.slots.map(({ number }) => ({ number, text: `R${request.context.round} Q${number}?` })),
  }));
  app.setReply("grade", (request) => {
    const verdict = request.context.answer.startsWith("Right")
      ? "correct"
      : request.context.answer.startsWith("Half")
        ? "partial"
        : "wrong";
    return {
      verdicts: request.context.ideas.map(({ id }) => ({ ideaId: id, verdict })),
      feedback: `Graded ${verdict}.`,
      ...(verdict === "correct" ? {} : { quote }),
    };
  });
  app.setReply("summarize", (request) => ({
    overview: "You know the sun's part; revisit rain.",
    takeaways: request.context.ideas.map(({ id, title }) => ({ ideaId: id, takeaway: `Remember ${title}.` })),
  }));
  await postSession(app, { name: "Water cycle", directions: "For a geography exam.", files: [water] });
  await app.whenIdle("Water cycle");
  await send(app, "Water cycle", { type: "acceptBriefing" });
  return "Water cycle";
}

function summaryFile(app: TestApp, id: string): string {
  return readFileSync(join(app.folders.sessionsFolder, id, "grill", "summary.md"), "utf8");
}

describe("the Summary file", () => {
  it("is written in Chinese with 中文: headings, fixed phrases, Status, Level and Verdict names, locations", async () => {
    harness = await createTestApp();
    const id = await grillInRoundOne(harness);
    harness.setReply("hint", () => ({ hint: "Think of a cold glass." }));
    harness.setReply("explain", () => ({ explanation: "Vapour cools into clouds.", quote }));
    harness.setReply("sideQuestion", () => ({
      answer: "Look at what the sun does.",
      isHint: true,
      location: quote.location,
    }));
    await setLanguage(harness, "zh");
    await send(harness, id, { type: "answer", questionId: "r1q1", answer: "Right: the sun heats the sea." });
    await send(harness, id, { type: "hint", questionId: "r1q2" });
    await send(harness, id, { type: "giveUp", questionId: "r1q2" });
    await send(harness, id, { type: "answer", questionId: "r1q3", answer: "Snow." });
    await send(harness, id, { type: "sideQuestion", question: "What does the sun do?" });

    await send(harness, id, { type: "writeSummary" });

    expect(summaryFile(harness, id)).toBe(
      [
        "# Water cycle · 📝 目前的总结",
        "",
        "## 学习方向",
        "",
        "For a geography exam.",
        "",
        "## 概述",
        "",
        "You know the sun's part; revisit rain.",
        "",
        "## 关键概念",
        "",
        "- 🟡 **Evaporation**（部分理解 · 解释）：Remember Evaporation.",
        "- ❌ **Condensation**（未理解 · 热身）：Remember Condensation.",
        "- ❌ **Rain**（未理解 · 热身）：Remember Rain.",
        "- ⬜ **Rivers**（未考问 · 热身）：Remember Rivers.",
        "- ⬜ **Ice**（未考问 · 热身）：Remember Ice.",
        "",
        "## 错误与纠正",
        "",
        "### 第 1 轮，第 2 题 · Condensation",
        "",
        "**问题：** R1 Q2?",
        "",
        "**你的回答：** —— 我不知道 ——",
        "",
        "**纠正：** Vapour cools into clouds.",
        "",
        "> Rain runs down to the sea in rivers.",
        "",
        "_来源_：water.pdf，第 4 页",
        "",
        "### 第 1 轮，第 3 题 · Rain",
        "",
        "**问题：** R1 Q3?",
        "",
        "**你的回答：** Snow.",
        "",
        "**纠正：** Graded wrong.",
        "",
        "> Rain runs down to the sea in rivers.",
        "",
        "_来源_：water.pdf，第 4 页",
        "",
        "## 术语表",
        "",
        "**Vapour**：",
        "Water as a gas.",
        "_来源_：water.pdf，第 1 页",
        "",
        "## 问答记录",
        "",
        "### 第 1 轮 · 5 道题",
        "",
        "**第 1 题**（热身 · Evaporation）：R1 Q1?",
        "",
        "回答：Right: the sun heats the sea.",
        "",
        "正确",
        "",
        "**第 2 题**（热身 · Condensation）：R1 Q2?",
        "",
        "回答：—— 我不知道 ——",
        "",
        "已放弃 · 1 条提示",
        "",
        "**第 3 题**（热身 · Rain）：R1 Q3?",
        "",
        "回答：Snow.",
        "",
        "不太对",
        "",
        "**第 4 题**（热身 · Rivers）：R1 Q4?",
        "",
        "回答：—— 尚未作答 ——",
        "",
        "**第 5 题**（热身 · Ice）：R1 Q5?",
        "",
        "回答：—— 尚未作答 ——",
        "",
        "## 附带问题",
        "",
        "**🙋 What does the sun do?**",
        "",
        "（这是提示，因为问的是一道还没答完的题）Look at what the sun does.",
        "",
        "_来源_：water.pdf，第 4 页",
        "",
      ].join("\n"),
    );
  });

  it("follows the Language at each Grill write, and English is as before", async () => {
    harness = await createTestApp();
    const id = await grillInRoundOne(harness);
    await send(harness, id, { type: "writeSummary" });
    expect(summaryFile(harness, id).split("\n")[0]).toBe("# Water cycle · 📝 Summary so far");

    await setLanguage(harness, "zh");
    await send(harness, id, { type: "answer", questionId: "r1q1", answer: "Right: the sun heats the sea." });
    expect(summaryFile(harness, id)).toContain(
      "## 关键概念\n\n- 🟡 **Evaporation**（部分理解 · 解释）：Remember Evaporation.",
    );

    await setLanguage(harness, "en");
    await send(harness, id, { type: "answer", questionId: "r1q2", answer: "Snow." });
    expect(summaryFile(harness, id)).toContain(
      "## Key ideas\n\n- 🟡 **Evaporation** (partial · Explain): Remember Evaporation.",
    );
    expect(summaryFile(harness, id)).toContain("### Round 1, Q2 · Condensation");
  });
});

describe("busy messages", () => {
  it("are in Chinese once 中文 is chosen, from the next command on", async () => {
    harness = await createTestApp();
    await postSession(harness, { name: "Water cycle", files: [water] });
    await harness.whenIdle("Water cycle");
    await send(harness, "Water cycle", { type: "acceptBriefing" });
    await setLanguage(harness, "zh");
    const gate = gatedReply({ verdicts: [{ ideaId: "i1", verdict: "correct" }], feedback: "对。" });
    harness.setReply("grade", gate.reply);

    const grading = sendCommand(harness, "Water cycle", {
      type: "answer",
      questionId: "r1q1",
      answer: "太阳把水加热成水汽。",
    });
    await gate.reached;

    expect((await readView(harness, "Water cycle")).busy).toEqual({
      command: { type: "answer", questionId: "r1q1", answer: "太阳把水加热成水汽。" },
      message: "正在评分…",
    });
    gate.release();
    await grading;
  });

  it("are in Chinese in Learn too, the Briefing's included", async () => {
    harness = await createTestApp();
    await setLanguage(harness, "zh");
    const briefing = gatedReply(briefReply);
    harness.setReply("brief", briefing.reply);
    const lesson = gatedReply(lessonReply);
    harness.setReply("lesson", lesson.reply);

    await postSession(harness, { name: "Water cycle", files: [water], startWith: "learn" });
    await briefing.reached;
    expect((await readView(harness, "Water cycle")).busy.message).toBe("正在阅读文档…");
    briefing.release();
    await harness.whenIdle("Water cycle");
    const learning = sendCommand(harness, "Water cycle", { type: "learnAcceptBriefing" });
    await lesson.reached;

    expect((await readView(harness, "Water cycle")).busy.message).toBe("正在写你的课…");
    lesson.release();
    await learning;
  });
});

const lessonReply = {
  title: "Why water rises",
  whyItMatters: "Your class needs to see how water moves.",
  sections: [
    {
      heading: "The sun warms the sea",
      text: "Warm water turns into vapour.",
      sources: [{ file: "water.pdf", page: 1 }],
    },
  ],
  example: { text: "A sunny day at the sea.", source: { file: "water.pdf", page: 1 } },
  recap: ["The sun warms water.", "Vapour rises."],
  buildsOnIdeaIds: [],
  referenceEntries: [{ label: "Evaporation", text: "Sun warms water, vapour rises." }],
  quiz: [
    {
      question: "What lifts water into the sky?",
      kind: "single",
      choices: ["Heat from the sun", "Wind across the waves", "Cold air from above"],
      correctIndexes: [0],
      explanation: "The sun's heat turns water into vapour.",
    },
    {
      question: "Which are true?",
      kind: "multiple",
      choices: ["Sun warms sea", "Warm water evaporates", "Cold makes vapour", "Rain falls up"],
      correctIndexes: [0, 1],
      explanation: "Heat makes vapour; cold doesn't.",
    },
  ],
};

async function learnPage(app: TestApp, path: string): Promise<string> {
  const response = await app.request(`/api/sessions/Water%20cycle/learn/${path}`);
  expect(response.status).toBe(200);
  return response.text();
}

describe("Learn's saved pages", () => {
  it("have their fixed text, footer, citations, reference sheet title and lang in Chinese with 中文", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    harness.setReply("lesson", () => lessonReply);
    await postSession(harness, { name: "Water cycle", files: [water], startWith: "learn" });
    await harness.whenIdle("Water cycle");
    await setLanguage(harness, "zh");

    await send(harness, "Water cycle", { type: "learnAcceptBriefing" });

    const [lesson] = (await readView(harness, "Water cycle")).learn.lessons;
    const page = await learnPage(harness, `lessons/${lesson.fileName}`);
    expect(page).toContain('<html lang="zh-CN">');
    expect(page).toContain('<a href="../../docs/water.pdf#page=1">📄 water，第 1 页</a>');
    expect(page).toContain("<h2>例子</h2>");
    expect(page).toContain("<h2>小结</h2>");
    expect(page).toContain("<h2>测验</h2>");
    expect(page).toContain("Which are true?（多选，选出所有正确项）");
    expect(page).toContain("<details><summary>显示答案</summary>");
    expect(page).toContain('<p class="sheets">参考：<a href="../reference/key-ideas.html">关键概念一览</a></p>');
    expect(page).toContain("<footer>Water cycle · 第 1 课 · Learn &amp; Grill</footer>");
    expect(page).not.toMatch(/Example|Recap|Quiz|Show answer|Reference:|Lesson 1|select all/);
    const sheet = await learnPage(harness, "reference/key-ideas.html");
    expect(sheet).toContain('<html lang="zh-CN">');
    expect(sheet).toContain("<title>关键概念一览 · Water cycle</title>");
    expect(sheet).toContain("<h1>关键概念一览</h1>");
  });

  it("follow the Language at each Learn write", async () => {
    harness = await createTestApp();
    harness.setReply("brief", () => briefReply);
    harness.setReply("lesson", () => lessonReply);
    await postSession(harness, { name: "Water cycle", files: [water], startWith: "learn" });
    await harness.whenIdle("Water cycle");
    await send(harness, "Water cycle", { type: "learnAcceptBriefing" });
    const [lesson] = (await readView(harness, "Water cycle")).learn.lessons;
    expect(await learnPage(harness, `lessons/${lesson.fileName}`)).toContain('<html lang="en">');

    await setLanguage(harness, "zh");
    await send(harness, "Water cycle", { type: "answerQuiz", lessonNumber: 1, questionIndex: 0, chosenIndexes: [0] });
    expect(await learnPage(harness, `lessons/${lesson.fileName}`)).toContain("<h2>例子</h2>");

    await setLanguage(harness, "en");
    await send(harness, "Water cycle", { type: "answerQuiz", lessonNumber: 1, questionIndex: 1, chosenIndexes: [0] });
    const page = await learnPage(harness, `lessons/${lesson.fileName}`);
    expect(page).toContain('<html lang="en">');
    expect(page).toContain("<h2>Example</h2>");
    expect(page).toContain("<footer>Water cycle · Lesson 1 · Learn &amp; Grill</footer>");
    expect(await learnPage(harness, "reference/key-ideas.html")).toContain("<h1>Key ideas at a glance</h1>");
  });
});
