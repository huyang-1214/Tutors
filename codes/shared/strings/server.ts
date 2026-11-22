// The text the server writes for the learner: busy messages, Translate's messages, a save whose files weren't written,
// a Model that is unavailable, the Summary file, the saved Lesson pages' and reference sheets' fixed headings and
// footer, a Web link's fetch problems, why a Page set wasn't saved, the folder picker's descriptions, why "Update
// models" failed, and Directions that are too long.
import { locationLabelIn } from "../locations";
import type { Language, SourceLocation, WebProblem } from "../schemas";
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

function enWebProblem(problem: WebProblem): string {
  switch (problem.kind) {
    case "invalidLink":
      return "This isn't a web address.";
    case "notHttp":
      return "Only http:// and https:// addresses can be fetched.";
    case "thisComputer":
      return "Addresses on this computer can't be fetched.";
    case "linkLocal":
      return "Link-local addresses (such as a cloud server's metadata service) can't be fetched.";
    case "unreachable":
      return "Couldn't reach the site.";
    case "timeout":
      return `It took longer than ${problem.seconds} seconds to load.`;
    case "tooLarge":
      return `It's larger than ${problem.megabytes} MB.`;
    case "tooManyRedirects":
      return `It redirected more than ${problem.limit} times.`;
    case "movedOutsideReach":
      return `It moved outside the link's reach, to ${problem.to}.`;
    case "robotsDisallowed":
      return "The site asks not to have this page crawled.";
    case "status":
      return `The site answered with HTTP status ${problem.status}.`;
    case "unsupportedType":
      return problem.contentType === ""
        ? "It isn't a web page or a supported file."
        : `It isn't a web page or a supported file (${problem.contentType}).`;
  }
}

function zhWebProblem(problem: WebProblem): string {
  switch (problem.kind) {
    case "invalidLink":
      return "这不是网址。";
    case "notHttp":
      return "只能抓取 http:// 或 https:// 开头的网址。";
    case "thisComputer":
      return "不能抓取这台电脑上的地址。";
    case "linkLocal":
      return "不能抓取链路本地地址（比如云服务器的元数据服务）。";
    case "unreachable":
      return "连不上这个网站。";
    case "timeout":
      return `超过 ${problem.seconds} 秒还没加载完。`;
    case "tooLarge":
      return `大于 ${problem.megabytes} MB。`;
    case "tooManyRedirects":
      return `重定向超过了 ${problem.limit} 次。`;
    case "movedOutsideReach":
      return `跳转到了链接的范围之外：${problem.to}`;
    case "robotsDisallowed":
      return "网站要求不要抓取这个网页。";
    case "status":
      return `网站返回了 HTTP 状态码 ${problem.status}。`;
    case "unsupportedType":
      return problem.contentType === ""
        ? "不是网页，也不是支持的文件。"
        : `不是网页，也不是支持的文件（${problem.contentType}）。`;
  }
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
  // A save kept the records but couldn't write the Session's files, as `reason` says; Retry writes them again.
  filesNotWritten: (reason: string): string =>
    `Your work is saved, but the Session's files couldn't be updated: ${sentence(reason, ".")} Retry updates them.`,
  // A Claude call failed because the SDK says its Model is unavailable or unknown (retired, say), as `reason` says.
  modelUnavailable: (reason: string): string =>
    `${sentence(reason, ".")} Choose another Model in Settings (try Update models).`,
  // The `reason` above when the SDK gave no words for it.
  modelNotAvailable: (model: string): string => `The model ${model} is unavailable.`,
  // `grill/summary.md`: only what the Summary screen doesn't show. Its headings and the phrases both show ("Directions",
  // "Round 1, Q2", "— I don't know —"…) are the Summary screen's own, and the Status, Level and Verdict names are
  // shared labels.
  summary: {
    // `**Evaporation** (partial · Explain)`, with the takeaway after it when there is one.
    ideaStanding: (title: string, status: string, level: string): string => `**${title}** (${status} · ${level})`,
    withTakeaway: (standing: string, takeaway: string): string => `${standing}: ${takeaway}`,
    question: (text: string): string => `**Question:** ${text}`,
    yourAnswer: (text: string): string => `**Your answer:** ${text}`,
    // A choice Question's right options.
    rightAnswer: (text: string): string => `**Right answer:** ${text}`,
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
  // A Web link: why a page or linked file wasn't fetched, why a crawl was refused, and a crawl that failed.
  web: {
    problem: enWebProblem,
    // A refused crawl: robots.txt's refusal says how to add the pages instead; any other is the link's problem.
    refusal: (problem: WebProblem): string =>
      problem.kind === "robotsDisallowed"
        ? "This site asks not to be crawled. To study its pages, save them from your browser (Ctrl+S) and drop the files in."
        : enWebProblem(problem),
    // A crawl that stopped on a fault of the app's own.
    crawlFailed: "Something went wrong on the server while finding the pages.",
    // Start was given a found item the fetched-pages store doesn't hold.
    notFetched: (name: string): string => `${name} isn't among the fetched pages any more. Find the pages again.`,
  },
  // Why found pages weren't saved to a Page set.
  pageSet: {
    fullPath: "Give the folder's full path, e.g. D:\\Study\\Databricks",
    notAFolder: (folder: string): string => `${folder} is a file, not a folder.`,
    // The folder is a listed Sessions folder itself; a folder inside one is fine.
    sessionsFolder: (folder: string): string =>
      `${folder} is a Sessions folder, which holds only Sessions. Choose a folder inside it, or another folder.`,
    // The folder is a Session's folder, or inside one.
    insideSession: (folder: string, session: string): string =>
      `${folder} is inside the Session folder ${session}. Choose a folder outside it.`,
    notAPageSet: (folder: string): string =>
      `${folder} holds other files and isn't a Page set. Choose an empty folder, or a Page set to add to.`,
    damaged: (folder: string): string => `The page-set.json in ${folder} can't be read, so nothing was saved.`,
    cantWrite: (folder: string, code: string): string => `${folder} can't be written to (${code}).`,
    // A folder to open as a Page set without a `page-set.json`, or with one that can't be read.
    notOne: "This folder isn't a Page set.",
    // A page the Page set lists whose file is gone.
    missingPage: "Missing from the Page set.",
  },
  // The Windows folder picker's description of the folder wanted.
  folderPicker: {
    sessionsFolder: "Choose a folder to keep Sessions in",
    pageSet: "Choose a folder for the Page set",
  },
  // Why "Update models" failed when the Claude login listed no models at all, or not within `seconds`.
  noModelsOffered: "Your Claude login offered no models.",
  modelListTimedOut: (seconds: number): string => `Claude didn't list the models within ${seconds} seconds.`,
  // The Directions, on the new-Session form and when edited in the Session top bar, refused over `max` characters.
  directionsTooLong: (max: number): string => `Keep the Directions to ${max} characters or fewer.`,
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
  filesNotWritten: (reason) => `你的进度已保存，但没能更新会话的文件：${sentence(reason, "。")}点重试会更新它们。`,
  modelUnavailable: (reason) => `${sentence(reason, "。")}请在设置里选择其他模型（可以试试“更新模型”）。`,
  modelNotAvailable: (model) => `模型 ${model} 不可用。`,
  summary: {
    ideaStanding: (title, status, level) => `**${title}**（${status} · ${level}）`,
    withTakeaway: (standing, takeaway) => `${standing}：${takeaway}`,
    question: (text) => `**问题：** ${text}`,
    yourAnswer: (text) => `**你的回答：** ${text}`,
    rightAnswer: (text) => `**正确答案：** ${text}`,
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
  web: {
    problem: zhWebProblem,
    refusal: (problem) =>
      problem.kind === "robotsDisallowed"
        ? "这个网站要求不要被抓取。要学习它的网页，可以在浏览器里保存（Ctrl+S），再把文件拖进来。"
        : zhWebProblem(problem),
    crawlFailed: "查找网页时服务器出了问题。",
    notFetched: (name) => `${name} 已不在抓取过的网页里了。请重新查找网页。`,
  },
  pageSet: {
    fullPath: "请填写文件夹的完整路径，例如 D:\\Study\\Databricks",
    notAFolder: (folder) => `${folder} 是文件，不是文件夹。`,
    sessionsFolder: (folder) => `${folder} 是会话文件夹，只存放会话。请选择它里面的一个文件夹，或另一个文件夹。`,
    insideSession: (folder, session) => `${folder} 在会话文件夹 ${session} 里面。请选择它之外的文件夹。`,
    notAPageSet: (folder) => `${folder} 里有其他文件，不是网页集。请选择一个空文件夹，或要添加到的网页集。`,
    damaged: (folder) => `${folder} 里的 page-set.json 无法读取，所以没有保存任何内容。`,
    cantWrite: (folder, code) => `无法写入 ${folder}（${code}）。`,
    notOne: "这个文件夹不是网页集。",
    missingPage: "网页集里缺少这个文件。",
  },
  folderPicker: {
    sessionsFolder: "选择存放会话的文件夹",
    pageSet: "选择网页集的文件夹",
  },
  noModelsOffered: "你的 Claude 登录没有提供任何模型。",
  modelListTimedOut: (seconds) => `Claude 没有在 ${seconds} 秒内列出模型。`,
  directionsTooLong: (max) => `学习方向不能超过 ${max} 个字符。`,
};

export type ServerStrings = typeof en;
export const serverStrings: Record<Language, ServerStrings> = { en, zh };
