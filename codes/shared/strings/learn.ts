// The Learn screens' own text: the LearnScreen, Lessons, the Quiz and Notes for Claude.
import type { Language } from "../schemas";

const en = {};

const zh: LearnStrings = {};

export type LearnStrings = typeof en;
export const learnStrings: Record<Language, LearnStrings> = { en, zh };
