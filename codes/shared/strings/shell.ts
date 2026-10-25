// The shell's own text: the left bar, the Settings page and the components both Modes share.
import type { Language } from "../schemas";

const en = {
  learnButton: "📘 Learn",
  learnButtonTitle: "Learn: lessons on your documents",
  grillButton: "🔥 Grill",
  grillButtonTitle: "Grill: questions until you understand",
  darkMode: "🌙 Dark mode",
  lightMode: "☀️ Light mode",
  settingsButton: "⚙️ Settings",
  settingsHeading: "Settings",
  languageRow: "Language",
  languageHelp: "The app and Claude use this language from now on. What's already written keeps its language.",
};

const zh: ShellStrings = {
  learnButton: "📘 学习",
  learnButtonTitle: "学习：用短课学懂你的文档",
  grillButton: "🔥 考问",
  grillButtonTitle: "考问：不断提问，直到你真正理解",
  darkMode: "🌙 深色模式",
  lightMode: "☀️ 浅色模式",
  settingsButton: "⚙️ 设置",
  settingsHeading: "设置",
  languageRow: "语言",
  languageHelp: "从现在起，应用和 Claude 都使用这种语言。已经写好的内容保持原来的语言。",
};

export type ShellStrings = typeof en;
export const shellStrings: Record<Language, ShellStrings> = { en, zh };
