// The shell's own text: the left bar, the Settings page and the components both Modes share.
import type { Effort, Language, Mode, TextSize } from "../schemas";
import { languageNames } from "./languages";

const textSizeNames: Record<TextSize, string> = {
  small: "Small",
  normal: "Normal",
  large: "Large",
  extraLarge: "Extra large",
};

const effortNames: Record<Effort, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

const en = {
  homeButton: "🏠 Home",
  learnButton: "📘 Learn",
  learnButtonTitle: "Learn: lessons on your documents",
  grillButton: "🔥 Grill",
  grillButtonTitle: "Grill: questions until you understand",
  darkMode: "🌙 Dark mode",
  lightMode: "☀️ Light mode",
  settingsButton: "⚙️ Settings",
  settingsHeading: "Settings",
  languageRow: "Language",
  languageHelp:
    "The app and Claude use this language until you close the app; it starts in English each time. What's already written keeps its language.",
  textSizeRow: "Text size",
  textSizeNames,
  textSizeHelp: "How large the app's text is. Your browser's zoom (Ctrl + / Ctrl −) makes everything larger instead.",
  quizLengthRow: "Questions per quiz",
  quizLengthHelp:
    "How many questions each new quiz has. Quizzes already written keep theirs until you regenerate the lesson.",
  grillFormatsRow: "Grill question formats",
  // Its second sentence warns about guesses when Single choice is the only format ticked.
  grillFormatsHelp: (singleOnly: boolean): string =>
    `Choice questions are checked instantly. ${singleOnly ? "With single choice only, a lucky guess can count." : "At Apply and Grill level they're multiple choice or open answer, so guesses rarely count."}`,
  modelRow: "Model",
  // A Model list row whose `value` is an alias, with the model it points to now.
  modelAlias: (displayName: string, resolvedModel: string): string => `${displayName} · ${resolvedModel}`,
  // Beside the Update models button while the Model list is the built-in one.
  modelListBuiltIn: "Press Update models to see every model your login offers",
  updateModels: "Update models",
  // Beside the Update models button once the Model list has been updated, with the day (YYYY-MM-DD).
  modelListUpdated: (date: string): string => `Last updated ${date}`,
  // After an update that no longer offers the saved Model, which the app switched.
  modelSwitched: (from: string, to: string): string => `${from} is no longer offered, so the Model is now ${to}.`,
  modelUpdateFailed: (problem: string): string => `Couldn't update models: ${problem}`,
  effortRow: "Effort",
  effortNames,
  // The Effort row's choice when the Model offers neither the chosen Effort nor High, so none is sent.
  effortModelDefault: "Model default",
  modelHelp:
    "Every Claude call in every session uses these, from the next call on. A higher effort goes deeper but is slower.",

  // What a failed request shows when no answer came.
  serverNoAnswer: "The server didn't respond.",
  cancel: "Cancel",
  save: "Save",
  close: "Close",
  retry: "Retry",
  loading: "Loading…",
  modeNames: { grill: "Grill", learn: "Learn" } satisfies Record<Mode, string>,
  clickToEdit: "Click to edit",

  // The Session top bar.
  backToMode: (modeName: string): string => `← ${modeName}`,
  backToModeTitle: (modeName: string): string => `Back to ${modeName}`,
  directionsTitle: (directions: string): string => `Directions: ${directions}`,
  noDirections: "(none)",
  copyAsNewSession: "⧉ Copy as new session",
  darkModeTitle: "Dark mode",
  lightModeTitle: "Light mode",
  rename: "✏ Rename",
  renameTitle: (folder: string): string => `Change the name shown in the app; the folder keeps its name (${folder})`,
  sessionTitle: "Session title",
  // "✏ Directions" by "✏ Rename", and the editor it opens: the dialog's heading also names its text box.
  editDirections: "✏ Directions",
  editDirectionsTitle: "Change what Claude focuses on from now on; what's already written stays as it is",
  directionsHeading: "Directions",
  directionsHelp:
    "What to focus on, why, and how deep. Claude follows them in everything it writes from now on, in Learn and Grill; what's already written stays as it is.",

  // A Session page before its Mode's screens.
  backToModePage: (modeName: string): string => `← Back to ${modeName}`,
  readingFailed: (problem: string): string => `Claude couldn't read the documents: ${problem}`,
  readingDocuments: "Reading documents…",
  readingTakes: " (usually 20–30 seconds)",

  // Ask Claude, in either Mode.
  sideQuestions: {
    heading: "Ask Claude",
    clear: "🧹 Clear",
    clearTitle: "Remove every answer from this panel. Claude's memory of them stays; Compact shrinks that.",
    compact: "🗜 Compact",
    confirmClear: (count: number): string => (count === 1 ? "Clear 1 answer?" : `Clear ${count} answers?`),
    clearButton: "Clear",
    compacting: "⏳ Compacting Claude's memory…",
    placeholder: "Ask Claude about the documents (doesn't change your progress). Enter sends, Shift+Enter adds a line…",
    ask: "Ask",
    hint: "(A hint, since it's about an open question) ",
  },
  sayItSimpler: "Say that again, simpler",

  startOver: {
    button: "↺ Start over",
    titles: { grill: "↺ Start Grill over?", learn: "↺ Start Learn over?" } satisfies Record<Mode, string>,
    keptLabel: "Kept:",
    deletedLabel: "Deleted:",
    kept: {
      grill: "documents, directions, key ideas and glossary, and everything in Learn.",
      learn: "documents, directions, key ideas, glossary and your notes for Claude, and everything in Grill.",
    } satisfies Record<Mode, string>,
    deleted: {
      grill:
        "every round, answer, hint, verdict and Side question, the summary (summary.md) and the Claude conversation. Every key idea goes back to unseen, Warm-up.",
      learn:
        "every lesson and its file, your quiz answers, the reference sheets, the Side questions and Learn's Claude conversation.",
    } satisfies Record<Mode, string>,
    same: "Same session and folder; you go back to the Briefing without a new Claude call. To keep this progress, use ⧉ Copy as new session instead.",
  },

  source: {
    open: "Open the source",
    viewer: (location: string): string => `Source: ${location}`,
    notInSession: "This document isn't in the session.",
    // A web Document's address, opened in a new tab.
    openOriginal: "🌐 open the original page",
  },

  glossary: {
    heading: "Glossary",
    empty: "No terms yet. Claude adds them as jargon comes up.",
    edit: "Edit this term",
    delete: "Delete this term",
    term: "Term",
    definition: "Definition",
  },

  levelBarTitle: (level: number, levelName: string): string => `Level ${level}: ${levelName}`,

  // The offer at the top of a Session page to translate its pieces not in the current Language.
  translation: {
    label: "Translation",
    // The Languages named in the banner's own Language: in English, each by its own name.
    languages: languageNames,
    offer: (from: string, to: string, pieces: number, minutes: number): string =>
      `Parts of this Session are in ${from}. Translate them into ${to}? (${pieces === 1 ? "1 piece" : `${pieces} pieces`}, about ${minutes === 1 ? "1 minute" : `${minutes} minutes`})`,
    translate: "Translate",
    notNow: "Not now",
  },
};

const zh: ShellStrings = {
  homeButton: "🏠 首页",
  learnButton: "📘 学习",
  learnButtonTitle: "学习：用短课学懂你的文档",
  grillButton: "🔥 考问",
  grillButtonTitle: "考问：不断提问，直到你真正理解",
  darkMode: "🌙 深色模式",
  lightMode: "☀️ 浅色模式",
  settingsButton: "⚙️ 设置",
  settingsHeading: "设置",
  languageRow: "语言",
  languageHelp: "关闭应用之前，应用和 Claude 都使用这种语言；每次启动时为英语。已经写好的内容保持原来的语言。",
  textSizeRow: "文字大小",
  textSizeNames: { small: "小", normal: "标准", large: "大", extraLarge: "特大" },
  textSizeHelp: "应用里文字的大小。浏览器的缩放（Ctrl + / Ctrl −）则会放大所有内容。",
  quizLengthRow: "每次测验的题数",
  quizLengthHelp: "每个新测验的题数。已经写好的测验保持原样，直到你重新生成那节课。",
  grillFormatsRow: "考问题型",
  grillFormatsHelp: (singleOnly) =>
    `选择题会立即判分。${singleOnly ? "只选单选题时，碰巧猜对也会算对。" : "在应用级和考问级，题目是多选题或开放回答，所以靠猜很难算对。"}`,
  modelRow: "模型",
  modelAlias: (displayName, resolvedModel) => `${displayName} · ${resolvedModel}`,
  modelListBuiltIn: "按“更新模型”即可看到你的 Claude 登录提供的所有模型",
  updateModels: "更新模型",
  modelListUpdated: (date) => `上次更新：${date}`,
  modelSwitched: (from, to) => `你的登录不再提供 ${from}，模型已换成 ${to}。`,
  modelUpdateFailed: (problem) => `无法更新模型：${problem}`,
  effortRow: "努力程度",
  effortNames: { low: "低", medium: "中", high: "高", xhigh: "超高", max: "最高" },
  effortModelDefault: "模型默认",
  modelHelp: "每个会话的每次 Claude 调用都从下一次调用起使用这些设置。努力程度越高，钻研越深，但也越慢。",

  serverNoAnswer: "服务器没有响应。",
  cancel: "取消",
  save: "保存",
  close: "关闭",
  retry: "重试",
  loading: "加载中…",
  modeNames: { grill: "考问", learn: "学习" },
  clickToEdit: "点击编辑",

  backToMode: (modeName) => `← ${modeName}`,
  backToModeTitle: (modeName) => `返回${modeName}`,
  directionsTitle: (directions) => `学习方向：${directions}`,
  noDirections: "（无）",
  copyAsNewSession: "⧉ 复制为新会话",
  darkModeTitle: "深色模式",
  lightModeTitle: "浅色模式",
  rename: "✏ 重命名",
  renameTitle: (folder) => `更改应用中显示的名称；文件夹名称不变（${folder}）`,
  sessionTitle: "会话标题",
  editDirections: "✏ 学习方向",
  editDirectionsTitle: "修改 Claude 此后侧重的内容；已写好的内容保持不变",
  directionsHeading: "学习方向",
  directionsHelp:
    "侧重什么、为什么、学到多深。此后 Claude 在学习和考问中写的所有内容都会遵循它；已写好的内容保持不变。",

  backToModePage: (modeName) => `← 返回${modeName}`,
  readingFailed: (problem) => `Claude 没能读取文档：${problem}`,
  readingDocuments: "正在阅读文档…",
  readingTakes: "（通常需要 20–30 秒）",

  sideQuestions: {
    heading: "问 Claude",
    clear: "🧹 清空",
    clearTitle: "清空这个面板里的所有回答。Claude 仍会记得它们；“压缩”可以缩减这部分记忆。",
    compact: "🗜 压缩",
    confirmClear: (count) => `清空 ${count} 条回答？`,
    clearButton: "清空",
    compacting: "⏳ 正在压缩 Claude 的记忆…",
    placeholder: "向 Claude 提问关于文档的问题（不影响你的进度）。按 Enter 发送，Shift+Enter 换行…",
    ask: "提问",
    hint: "（这是提示，因为问的是一道还没答完的题）",
  },
  sayItSimpler: "说得再简单点",

  startOver: {
    button: "↺ 重新开始",
    titles: { grill: "↺ 重新开始考问？", learn: "↺ 重新开始学习？" },
    keptLabel: "保留：",
    deletedLabel: "删除：",
    kept: {
      grill: "文档、学习方向、关键概念和术语表，以及学习模式中的一切。",
      learn: "文档、学习方向、关键概念、术语表和你给 Claude 的备注，以及考问模式中的一切。",
    },
    deleted: {
      grill:
        "所有轮次、回答、提示、评判和“问 Claude”里的问答，总结（summary.md）以及 Claude 对话。每个关键概念都回到未考问、热身级。",
      learn: "所有课程及其文件、你的测验答案、参考表、“问 Claude”里的问答，以及学习模式的 Claude 对话。",
    },
    same: "会话和文件夹不变；你会回到导读，不会重新调用 Claude。想保留现在的进度，请改用 ⧉ 复制为新会话。",
  },

  source: {
    open: "打开出处",
    viewer: (location) => `出处：${location}`,
    notInSession: "这份文档不在本会话中。",
    openOriginal: "🌐 打开原网页",
  },

  glossary: {
    heading: "术语表",
    empty: "还没有术语。遇到专业词汇时，Claude 会添加进来。",
    edit: "编辑这个术语",
    delete: "删除这个术语",
    term: "术语",
    definition: "释义",
  },

  levelBarTitle: (level, levelName) => `第 ${level} 级：${levelName}`,

  translation: {
    label: "翻译",
    // English is 英文 in Chinese.
    languages: { ...languageNames, en: "英文" },
    offer: (from, to, pieces, minutes) =>
      `本会话有部分内容是${from}。要把它们翻译成${to}吗？（${pieces} 项，约 ${minutes} 分钟）`,
    translate: "翻译",
    notNow: "以后再说",
  },
};

export type ShellStrings = typeof en;
export const shellStrings: Record<Language, ShellStrings> = { en, zh };
