// The text the server writes for the learner: busy messages, the Summary file, and the saved Lesson pages' and
// reference sheets' fixed headings and footer.
import type { LocationWords } from "../locations";
import type { Language, SourceLocation } from "../schemas";

// The Summary file's own location words, as it has always written them: `page 3`, and a heading without `§`.
const englishLocationWords: LocationWords = {
  page: (page) => `page ${page}`,
  slide: (slide) => `slide ${slide}`,
  sheet: (sheet) => `sheet ${sheet}`,
  heading: (heading) => heading,
  separator: ", ",
};

const chineseLocationWords: LocationWords = {
  page: (page) => `第 ${page} 页`,
  slide: (slide) => `第 ${slide} 张幻灯片`,
  sheet: (sheet) => `工作表 ${sheet}`,
  heading: (heading) => heading,
  separator: "，",
};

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
  },
  // `grill/summary.md`. The Status, Level and Verdict names come from the shared labels.
  summary: {
    title: (session: string, finished: boolean): string =>
      `${session} · ${finished ? "🎉 Finished" : "📝 Summary so far"}`,
    directions: "Directions",
    noDirections: "(none)",
    overview: "Overview",
    keyIdeas: "Key ideas",
    // `**Evaporation** (partial · Explain)`, with the takeaway after it when there is one.
    ideaStanding: (title: string, status: string, level: string): string => `**${title}** (${status} · ${level})`,
    withTakeaway: (standing: string, takeaway: string): string => `${standing}: ${takeaway}`,
    mistakes: "Mistakes and corrections",
    mistakeHeading: (round: number, question: number, ideas: string): string =>
      `Round ${round}, Q${question} · ${ideas}`,
    question: (text: string): string => `**Question:** ${text}`,
    yourAnswer: (text: string): string => `**Your answer:** ${text}`,
    correction: (text: string): string => `**Correction:** ${text}`,
    source: (location: SourceLocation): string => `_Source_: ${summaryLocation(englishLocationWords)(location)}`,
    none: "None.",
    glossary: "Glossary",
    noTerms: "No terms yet.",
    term: (term: string): string => `**${term}**:`,
    history: "Question and answer history",
    noRounds: "No rounds yet.",
    roundHeading: (round: number, final: boolean, questions: number): string =>
      `Round ${round}${final ? " · Final round" : ""} · ${questions} question${questions === 1 ? "" : "s"}`,
    questionEntry: (number: number, level: string, ideas: string, text: string): string =>
      `**Q${number}** (${level} · ${ideas}): ${text}`,
    answer: (text: string): string => `Answer: ${text}`,
    // A Question on several ideas gives each its Verdict.
    ideaVerdict: (idea: string, verdict: string): string => `${idea}: ${verdict}`,
    hints: (count: number): string => `${count} hint${count === 1 ? "" : "s"}`,
    sideQuestions: "Side questions",
    // Before a Side question's answer that is a Hint for an open Question.
    hintAnswer: (answer: string): string => `(A hint, since it's about an open question) ${answer}`,
    gaveUp: "— I don't know —",
    notAnswered: "— not answered yet —",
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
  // Between the titles of the ideas a Question or a Review lesson's section is on.
  ideaSeparator: ", ",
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
  },
  summary: {
    title: (session, finished) => `${session} · ${finished ? "🎉 已完成" : "📝 目前的总结"}`,
    directions: "学习要求",
    noDirections: "（无）",
    overview: "概述",
    keyIdeas: "关键概念",
    ideaStanding: (title, status, level) => `**${title}**（${status} · ${level}）`,
    withTakeaway: (standing, takeaway) => `${standing}：${takeaway}`,
    mistakes: "错误与纠正",
    mistakeHeading: (round, question, ideas) => `第 ${round} 轮第 ${question} 题 · ${ideas}`,
    question: (text) => `**问题：** ${text}`,
    yourAnswer: (text) => `**你的回答：** ${text}`,
    correction: (text) => `**纠正：** ${text}`,
    source: (location) => `_来源_：${summaryLocation(chineseLocationWords)(location)}`,
    none: "无。",
    glossary: "术语表",
    noTerms: "还没有术语。",
    term: (term) => `**${term}**：`,
    history: "问答记录",
    noRounds: "还没有轮次。",
    roundHeading: (round, final, questions) => `第 ${round} 轮${final ? " · 最终轮" : ""} · ${questions} 道题`,
    questionEntry: (number, level, ideas, text) => `**第 ${number} 题**（${level} · ${ideas}）：${text}`,
    answer: (text) => `回答：${text}`,
    ideaVerdict: (idea, verdict) => `${idea}：${verdict}`,
    hints: (count) => `${count} 次提示`,
    sideQuestions: "向 Claude 提问",
    hintAnswer: (answer) => `（这是提示，因为问题和一道还没答完的题有关）${answer}`,
    gaveUp: "— 我不知道 —",
    notAnswered: "— 还没回答 —",
  },
  learnPages: {
    showAnswer: "显示答案",
    reference: "参考：",
    lessonNumber: (number) => `第 ${number} 课`,
    reviewLessonHeading: (number, title) => `复习课 ${number}：${title}`,
  },
  ideaSeparator: "、",
};

export type ServerStrings = typeof en;
export const serverStrings: Record<Language, ServerStrings> = { en, zh };

// A source location as the Summary file gives it: the file's full name, then where in it (`water.pdf, page 3`).
function summaryLocation(words: LocationWords): (location: SourceLocation) => string {
  return ({ file, page, slide, sheet, heading }) => {
    const parts = [file];
    if (page !== undefined) parts.push(words.page(page));
    if (slide !== undefined) parts.push(words.slide(slide));
    if (sheet !== undefined) parts.push(words.sheet(sheet));
    if (heading !== undefined) parts.push(words.heading(heading));
    return parts.join(words.separator);
  };
}
