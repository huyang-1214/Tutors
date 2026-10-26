// The Grill screens' own text: the Round, its Questions and feedback, the Key ideas panel and the Summary screen.
import type { Language } from "../schemas";

const en = {
  // RoundScreen
  round: (number: number): string => `Round ${number}`,
  finalRoundTag: "Final round",
  finalRoundRule:
    "Every question connects several key ideas at Grill level. Pass by getting every one right, unhinted.",
  nextRound: "Next round →",
  startFinalRound: "Start the Final round →",
  summarySoFar: "📝 Summary so far",
  summarySoFarTitle: "Claude writes where you stand now; Grill carries on when you come back",
  // The Key ideas panel's toggle; the arrow follows.
  keyIdeasToggle: (understood: number, total: number): string => `💡 Key ideas ${understood}/${total}`,
  keyIdeasUnderstood: (understood: number, total: number): string => `Key ideas ${understood}/${total} understood`,
  lessonDone: "📘 lesson done",

  // QuestionCard
  questionNumber: (number: number): string => `Q${number}`,
  // Labels followed at once by Claude's text carry their own space, as Chinese wants none.
  ideasLabel: (count: number): string => (count === 1 ? "Idea: " : "Ideas: "),
  hintLabel: (number: number): string => `💡 Hint ${number}: `,
  answerPlaceholder: "Your answer, in your own words…",
  answerLabel: (number: number): string => `Your answer to Q${number}`,
  hintButton: (left: number): string => `Hint (${left} left)`,
  hintTitle: "Each hint is more detailed",
  noHintsTitle: "No hints left: answer, or say you don't know",
  giveUpButton: "I don't know",
  submitButton: "Submit",
  // A Multiple choice Question's note after its format's name, which names its options' group.
  pickAllThatApply: " · Pick all that apply",
  // A choice Question once closed: each pick marked ✓ or ✗ (these name the marks), and the right options tagged.
  rightPick: "Right pick",
  wrongPick: "Wrong pick",
  rightOption: "Right answer",
  // A Give up, where the Answer would be.
  gaveUpAnswer: "— I don't know —",
  // Under a missed Question; named after the idea when the Question tests several.
  learnThis: "📘 Learn this",
  learnThisIdea: "📘 Learn this: ",

  // Feedback
  correctWithHint: " (with a hint, so it counts as partial)",

  // SummaryScreen
  finished: "🎉 Finished",
  newSession: "＋ New session",
  backToGrillHome: "← Back to Grill home",
  backToQuestions: "← Back to questions",
  summaryMissing: "The summary isn't written yet.",
  writeSummaryNow: "Write it now",
  directionsHeading: "Directions",
  overviewHeading: "Overview",
  keyIdeasHeading: "Key ideas",
  mistakesHeading: "Mistakes and corrections",
  none: "None.",
  historyHeading: "Question and answer history",
  sideQuestionsHeading: "Side questions",
  roundAndQuestion: (round: number, question: number): string => `Round ${round}, Q${question}`,
  // The history's line for a Round: `Round 2 · Final round · 3 questions`.
  roundLine: (round: number, final: boolean, questions: number): string =>
    `Round ${round}${final ? " · Final round" : ""} · ${questions} question${questions === 1 ? "" : "s"}`,
  hintsUsed: (count: number): string => ` · ${count} hint${count === 1 ? "" : "s"}`,
  notAnsweredYet: "— not answered yet —",
  // A choice Question's Answer: the options picked, and under a mistake the right ones.
  optionSeparator: "; ",
  rightAnswerLabel: "Right answer: ",
};

const zh: GrillStrings = {
  round: (number) => `第 ${number} 轮`,
  finalRoundTag: "最终轮",
  finalRoundRule: "每道题都把几个关键概念联系起来，难度为考问级。每道题都不用提示并全部答对，才算通过。",
  nextRound: "下一轮 →",
  startFinalRound: "开始最终轮 →",
  summarySoFar: "📝 目前的总结",
  summarySoFarTitle: "Claude 先写下你现在的掌握情况；回来后考问接着进行",
  keyIdeasToggle: (understood, total) => `💡 关键概念 ${understood}/${total}`,
  keyIdeasUnderstood: (understood, total) => `已理解 ${understood}/${total} 个关键概念`,
  lessonDone: "📘 课已学完",

  questionNumber: (number) => `第 ${number} 题`,
  ideasLabel: () => "概念：",
  hintLabel: (number) => `💡 提示 ${number}：`,
  answerPlaceholder: "用你自己的话回答……",
  answerLabel: (number) => `你对第 ${number} 题的回答`,
  hintButton: (left) => `提示（还剩 ${left} 条）`,
  hintTitle: "每条提示都比上一条更详细",
  noHintsTitle: "提示已用完：请作答，或者说你不知道",
  giveUpButton: "我不知道",
  submitButton: "提交",
  pickAllThatApply: " · 选出所有正确项",
  rightPick: "选对了",
  wrongPick: "选错了",
  rightOption: "正确答案",
  gaveUpAnswer: "—— 我不知道 ——",
  learnThis: "📘 学习这个概念",
  learnThisIdea: "📘 学习这个概念：",

  correctWithHint: "（用了提示，因此算作部分正确）",

  finished: "🎉 已完成",
  newSession: "＋ 新建会话",
  backToGrillHome: "← 返回考问首页",
  backToQuestions: "← 返回题目",
  summaryMissing: "总结还没有写。",
  writeSummaryNow: "现在就写",
  directionsHeading: "学习方向",
  overviewHeading: "概述",
  keyIdeasHeading: "关键概念",
  mistakesHeading: "错误与纠正",
  none: "无。",
  historyHeading: "问答记录",
  sideQuestionsHeading: "附带问题",
  roundAndQuestion: (round, question) => `第 ${round} 轮，第 ${question} 题`,
  roundLine: (round, final, questions) => `第 ${round} 轮${final ? " · 最终轮" : ""} · ${questions} 道题`,
  hintsUsed: (count) => ` · ${count} 条提示`,
  notAnsweredYet: "—— 尚未作答 ——",
  optionSeparator: "；",
  rightAnswerLabel: "正确答案：",
};

export type GrillStrings = typeof en;
export const grillStrings: Record<Language, GrillStrings> = { en, zh };
