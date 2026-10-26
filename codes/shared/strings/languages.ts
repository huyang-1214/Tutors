// The Languages' own names and tags, the same whatever the current Language is.
import type { Language } from "../schemas";

// Each Language's name in its own language.
export const languageNames: Record<Language, string> = { en: "English", zh: "中文" };

// The `lang` attribute of the web document and the saved pages.
export const languageTags: Record<Language, string> = { en: "en", zh: "zh-CN" };
