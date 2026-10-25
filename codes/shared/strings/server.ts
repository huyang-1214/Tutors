// The text the server writes for the learner: busy messages, the Summary file, and the saved Lesson pages' and
// reference sheets' fixed headings and footer.
import type { Language } from "../schemas";

const en = {};

const zh: ServerStrings = {};

export type ServerStrings = typeof en;
export const serverStrings: Record<Language, ServerStrings> = { en, zh };
