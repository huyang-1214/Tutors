// The home pages' and Session management's own text: the heroes, the new-Session form, the lists, the Sessions
// folder bar, Delete and Restore, and the Session name rules' messages.
import type { Language } from "../schemas";

const en = {};

const zh: HomeStrings = {};

export type HomeStrings = typeof en;
export const homeStrings: Record<Language, HomeStrings> = { en, zh };
