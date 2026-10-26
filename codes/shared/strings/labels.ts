// The shared labels, read by every area: Level, Verdict, Status and Question format names, source locations, the
// reference sheets' titles and the separator between idea titles. Display only: the Level names inside Claude prompts
// are `levelNames` in `shared/levels.ts`, always English.
import type { ReferenceSheet } from "../lessonProgress";
import { levelNames } from "../levels";
import { fileStem, locationLabelIn, type LocationWords } from "../locations";
import type { IdeaStatus, Language, Level, QuestionFormat, SourceLocation, Verdict } from "../schemas";

export type LabelStrings = {
  levelNames: Record<Level, string>;
  verdictNames: Record<Verdict, string>;
  statusNames: Record<IdeaStatus, string>;
  questionFormatNames: Record<QuestionFormat, string>;
  // The words `locationLabel` is made of: `water, p.3` / `water，第 3 页`.
  locationWords: LocationWords;
  locationLabel: (location: SourceLocation) => string;
  // By the kind of Lesson the sheet is made from.
  referenceSheetTitles: Record<ReferenceSheet["from"], string>;
  // Between the titles of the ideas a Question or a Review lesson's section is on.
  ideaSeparator: string;
};

const englishLocationWords: LocationWords = {
  file: fileStem,
  page: (page) => `p.${page}`,
  slide: (slide) => `slide ${slide}`,
  sheet: (sheet) => `sheet ${sheet}`,
  heading: (heading) => `§ ${heading}`,
  separator: ", ",
};

const chineseLocationWords: LocationWords = {
  file: fileStem,
  page: (page) => `第 ${page} 页`,
  slide: (slide) => `第 ${slide} 张幻灯片`,
  sheet: (sheet) => `工作表 ${sheet}`,
  heading: (heading) => `§ ${heading}`,
  separator: "，",
};

const en: LabelStrings = {
  levelNames,
  verdictNames: { correct: "Correct", partial: "Partly right", wrong: "Not quite", "gave-up": "Gave up" },
  statusNames: { understood: "understood", partial: "partial", missed: "missed", unseen: "unseen" },
  questionFormatNames: { open: "Open answer", single: "Single choice", multiple: "Multiple choice" },
  locationWords: englishLocationWords,
  locationLabel: locationLabelIn(englishLocationWords),
  referenceSheetTitles: { idea: "Key ideas at a glance", review: "How it all fits together" },
  ideaSeparator: ", ",
};

const zh: LabelStrings = {
  levelNames: { 1: "热身", 2: "解释", 3: "应用", 4: "考问" },
  verdictNames: { correct: "正确", partial: "部分正确", wrong: "不太对", "gave-up": "已放弃" },
  statusNames: { understood: "已理解", partial: "部分理解", missed: "未理解", unseen: "未考问" },
  questionFormatNames: { open: "开放回答", single: "单选", multiple: "多选" },
  locationWords: chineseLocationWords,
  locationLabel: locationLabelIn(chineseLocationWords),
  referenceSheetTitles: { idea: "关键概念一览", review: "各部分如何联系在一起" },
  ideaSeparator: "、",
};

export const labelStrings: Record<Language, LabelStrings> = { en, zh };
