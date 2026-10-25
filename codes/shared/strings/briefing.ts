// The Briefing screen's own text, in both Modes.
import type { Language } from "../schemas";

const en = {};

const zh: BriefingStrings = {};

export type BriefingStrings = typeof en;
export const briefingStrings: Record<Language, BriefingStrings> = { en, zh };
