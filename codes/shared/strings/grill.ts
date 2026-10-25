// The Grill screens' own text: the Round, its Questions and feedback, the Key ideas panel and the Summary screen.
import type { Language } from "../schemas";

const en = {};

const zh: GrillStrings = {};

export type GrillStrings = typeof en;
export const grillStrings: Record<Language, GrillStrings> = { en, zh };
