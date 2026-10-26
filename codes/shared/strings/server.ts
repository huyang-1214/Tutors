// The text the server writes for the learner: busy messages, Translate's messages, the Summary file, and the saved
// Lesson pages' and reference sheets' fixed headings and footer.
import { locationLabelIn } from "../locations";
import type { Language, SourceLocation } from "../schemas";
import { labelStrings } from "./labels";

// A source location as the Summary file gives it, in the shared labels' words but, as it has always written them, with
// the file's full name and a heading without `§`; English says `page 3`: `water.pdf, page 3`.
const summaryLocation = {
  en: locationLabelIn({
    ...labelStrings.en.locationWords,
    file: (file) => file,
    page: (page) => `page ${page}`,
    heading: (heading) => heading,
  }),
  zh: locationLabelIn({ ...labelStrings.zh.locationWords, file: (file) => file, heading: (heading) => heading }),
} satisfies Record<Language, unknown>;

// Items joined with `separator`, the last two with `last`.
function listed(items: string[], separator: string, last: string): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(separator)}${last}${items.at(-1)}`;
}

// The text as a sentence: ended with `stop` unless it ends with a full stop, question or exclamation mark already.
function sentence(text: string, stop: string): string {
  const trimmed = text.trim();
  return /[.!?。！？]$/.test(trimmed) ? trimmed : `${trimmed}${stop}`;
}

const en = {
  // What Claude is doing, shown while a command runs.
  busy: {
    readingDocuments: "Reading documents…",
    lookingForIdeas: "Looking for your ideas in the documents…",
    writingSummary: "Writing your summary…",
    buildingFirstRound: "Building Round 1…",
    buildingFinalRound: "Building the Final round…",
    buildingNextRound: "Building the next round…",
    grading: "Grading…",
    thinkingOfHint: "Thinking of a hint…",
    explaining: "Explaining…",
    askingClaude: "Asking Claude…",
    simplifying: "Simplifying…",
    compactingGrill: "Compacting Claude's memory of this Grill…",
    writingLesson: "Writing your lesson…",
    writingReviewLesson: "Writing your review lesson…",
    rewritingLessonWithAnswer: "Rewriting your lesson with that answer…",
    writingLessonAgain: "Writing your lesson again…",
    compactingLearn: "Compacting Claude's memory of this Learn…",
    translating: (number: number, count: number): string => `Translating ${number} of ${count}…`,
  },
  // Translate: the pieces of a Session it names, and what it answers.
  translation: {
    pieces: {
      briefing: "the Briefing",
      lesson: (number: number): string => `Lesson ${number}`,
      round: (number: number): string => `Round ${number}`,
      sideQuestions: { learn: "Learn's Ask Claude answers", grill: "Grill's Ask Claude answers" },
      summary: "the Summary",
    },
    // `pieces` named as a list: "the Briefing, Lesson 2 and Round 1".
    failed: (pieces: string[]): string =>
      `Couldn't translate ${listed(pieces, ", ", " and ")}. Retry translates what is still missing.`,
    // Some `pieces` failed, then the run ended on another error, whose message is `reason`.
    stopped: (pieces: string[], reason: string): string =>
      `Couldn't translate ${listed(pieces, ", ", " and ")}, and then translating stopped: ${sentence(reason, ".")} Retry translates what is still missing.`,
    nothingMissing: "Nothing in this Session is left to translate.",
  },
  // `grill/summary.md`: only what the Summary screen doesn't show. Its headings and the phrases both show ("Directions",
  // "Round 1, Q2", "— I don't know —"…) are the Summary screen's own, and the Status, Level and Verdict names are
  // shared labels.
  summary: {
    // `**Evaporation** (partial · Explain)`, with the takeaway after it when there is one.
    ideaStanding: (title: string, status: string, level: string): string => `**${title}** (${status} · ${level})`,
    withTakeaway: (standing: string, takeaway: string): string => `${standing}: ${takeaway}`,
    question: (text: string): string => `**Question:** ${text}`,
    yourAnswer: (text: string): string => `**Your answer:** ${text}`,
    correction: (text: string): string => `**Correction:** ${text}`,
    source: (location: SourceLocation): string => `_Source_: ${summaryLocation.en(location)}`,
    noTerms: "No terms yet.",
    term: (term: string): string => `**${term}**:`,
    noRounds: "No rounds yet.",
    questionEntry: (number: number, level: string, ideas: string, text: string): string =>
      `**Q${number}** (${level} · ${ideas}): ${text}`,
    answer: (text: string): string => `Answer: ${text}`,
    // A Question on several ideas gives each its Verdict.
    ideaVerdict: (idea: string, verdict: string): string => `${idea}: ${verdict}`,
    hints: (count: number): string => `${count} hint${count === 1 ? "" : "s"}`,
  },
  // Learn's saved Lesson pages and reference sheets: only what the Learn screen doesn't show. The headings both show
  // ("Builds on: ", "Example", "Quiz"…) are the Learn screen's own, and the reference sheets' titles are shared labels.
  // Values are HTML: what is passed in is already escaped.
  learnPages: {
    showAnswer: "Show answer",
    // A label and its list, with no space added between them, as on the Learn screen.
    reference: "Reference: ",
    lessonNumber: (number: number): string => `Lesson ${number}`,
    reviewLessonHeading: (number: number, title: string): string => `Review lesson ${number}: ${title}`,
  },
};

const zh: ServerStrings = {
  busy: {
    readingDocuments: "正在阅读文档…",
    lookingForIdeas: "正在文档里查找你添加的概念…",
    writingSummary: "正在写你的总结…",
    buildingFirstRound: "正在出第 1 轮题…",
    buildingFinalRound: "正在出最终轮的题…",
    buildingNextRound: "正在出下一轮题…",
    grading: "正在评分…",
    thinkingOfHint: "正在想提示…",
    explaining: "正在讲解…",
    askingClaude: "正在问 Claude…",
    simplifying: "正在简化…",
    compactingGrill: "正在压缩 Claude 对这次考问的记忆…",
    writingLesson: "正在写你的课…",
    writingReviewLesson: "正在写你的复习课…",
    rewritingLessonWithAnswer: "正在把这个回答写进你的课…",
    writingLessonAgain: "正在重新写你的课…",
    compactingLearn: "正在压缩 Claude 对这次学习的记忆…",
    translating: (number, count) => `正在翻译第 ${number} 项，共 ${count} 项…`,
  },
  translation: {
    pieces: {
      briefing: "导读",
      lesson: (number) => `第 ${number} 课`,
      round: (number) => `第 ${number} 轮`,
      sideQuestions: { learn: "学习中“问 Claude”的回答", grill: "考问中“问 Claude”的回答" },
      summary: "总结",
    },
    failed: (pieces) => `没能翻译${listed(pieces, "、", "和")}。点重试会翻译还没翻译的部分。`,
    stopped: (pieces, reason) =>
      `没能翻译${listed(pieces, "、", "和")}，之后翻译中断了：${sentence(reason, "。")}点重试会翻译还没翻译的部分。`,
    nothingMissing: "这个会话没有要翻译的内容了。",
  },
  summary: {
    ideaStanding: (title, status, level) => `**${title}**（${status} · ${level}）`,
    withTakeaway: (standing, takeaway) => `${standing}：${takeaway}`,
    question: (text) => `**问题：** ${text}`,
    yourAnswer: (text) => `**你的回答：** ${text}`,
    correction: (text) => `**纠正：** ${text}`,
    source: (location) => `_来源_：${summaryLocation.zh(location)}`,
    noTerms: "还没有术语。",
    term: (term) => `**${term}**：`,
    noRounds: "还没有轮次。",
    questionEntry: (number, level, ideas, text) => `**第 ${number} 题**（${level} · ${ideas}）：${text}`,
    answer: (text) => `回答：${text}`,
    ideaVerdict: (idea, verdict) => `${idea}：${verdict}`,
    hints: (count) => `${count} 条提示`,
  },
  learnPages: {
    showAnswer: "显示答案",
    reference: "参考：",
    lessonNumber: (number) => `第 ${number} 课`,
    reviewLessonHeading: (number, title) => `复习课 ${number}：${title}`,
  },
};

export type ServerStrings = typeof en;
export const serverStrings: Record<Language, ServerStrings> = { en, zh };
