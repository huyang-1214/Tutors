// The Briefing screen's own text, in both Modes.
import type { Language, Mode } from "../schemas";

const en = {
  subtitle: "Briefing",
  heading: "Briefing",
  // Between the Documents' names.
  fileSeparator: ", ",
  keyIdeas: (count: number): string => `Key ideas (${count})`,
  // What the Mode does with the Key ideas, after the help line.
  purposes: {
    grill: "Grill questions you on each one until you understand it.",
    learn: "Learn teaches each one in a short lesson.",
  } satisfies Record<Mode, string>,
  editableHelp: (purpose: string): string => `Click an idea to edit it; add or remove ideas. ${purpose}`,
  lockedHelp: (purpose: string): string => `🔒 The other mode has started, so these key ideas are locked. ${purpose}`,
  ideaTitle: "Idea title",
  ideaDescription: "What this idea says, in a sentence",
  remove: "remove",
  keepOne: "Keep at least one idea",
  addIdea: "＋ Add idea",
  glossary: "Glossary",
  start: { grill: "Start Round 1 →", learn: "Start learning →" } satisfies Record<Mode, string>,
  notInDocuments: "Not found in the documents. Keep it (Start again) or remove it.",
  sourcesLater: "Sources are looked up when you start.",
};

const zh: BriefingStrings = {
  subtitle: "导读",
  heading: "导读",
  fileSeparator: "、",
  keyIdeas: (count) => `关键概念（${count}）`,
  purposes: {
    grill: "考问会就每个概念向你提问，直到你理解为止。",
    learn: "学习会用一节短课讲解每个概念。",
  },
  editableHelp: (purpose) => `点击概念即可编辑；也可以添加或移除概念。${purpose}`,
  lockedHelp: (purpose) => `🔒 另一个模式已经开始，这些关键概念已锁定。${purpose}`,
  ideaTitle: "概念标题",
  ideaDescription: "用一句话说明这个概念",
  remove: "移除",
  keepOne: "至少保留一个概念",
  addIdea: "＋ 添加概念",
  glossary: "术语表",
  start: { grill: "开始第 1 轮 →", learn: "开始学习 →" },
  notInDocuments: "在文档中没有找到。可以保留它（再点一次开始），或者把它移除。",
  sourcesLater: "开始时会查找出处。",
};

export type BriefingStrings = typeof en;
export const briefingStrings: Record<Language, BriefingStrings> = { en, zh };
