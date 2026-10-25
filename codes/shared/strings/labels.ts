// The shared labels, read by every area: Level, Verdict and Status names, source locations and the reference sheets'
// titles. Display only: the Level names inside Claude prompts are `levelNames` in `shared/levels.ts`, always English.
import type { ReferenceSheet } from "../lessonProgress";
import { locationLabel, locationLabelIn } from "../locations";
import type { IdeaStatus, Language, Level, SourceLocation, Verdict } from "../schemas";

export type LabelStrings = {
  levelNames: Record<Level, string>;
  verdictNames: Record<Verdict, string>;
  statusNames: Record<IdeaStatus, string>;
  // `water, p.3` / `water，第 3 页`.
  locationLabel: (location: SourceLocation) => string;
  // By the kind of Lesson the sheet is made from.
  referenceSheetTitles: Record<ReferenceSheet["from"], string>;
};

const en: LabelStrings = {
  levelNames: { 1: "Warm-up", 2: "Explain", 3: "Apply", 4: "Grill" },
  verdictNames: { correct: "Correct", partial: "Partly right", wrong: "Not quite", "gave-up": "Gave up" },
  statusNames: { understood: "understood", partial: "partial", missed: "missed", unseen: "unseen" },
  locationLabel,
  referenceSheetTitles: { idea: "Key ideas at a glance", review: "How it all fits together" },
};

const zh: LabelStrings = {
  levelNames: { 1: "热身", 2: "解释", 3: "应用", 4: "考问" },
  verdictNames: { correct: "正确", partial: "部分正确", wrong: "不太对", "gave-up": "已放弃" },
  statusNames: { understood: "已理解", partial: "部分理解", missed: "未理解", unseen: "未考问" },
  locationLabel: locationLabelIn({
    page: (page) => `第 ${page} 页`,
    slide: (slide) => `第 ${slide} 张幻灯片`,
    sheet: (sheet) => `工作表 ${sheet}`,
    heading: (heading) => `§ ${heading}`,
    separator: "，",
  }),
  referenceSheetTitles: { idea: "关键概念一览", review: "各部分如何联系在一起" },
};

export const labelStrings: Record<Language, LabelStrings> = { en, zh };
