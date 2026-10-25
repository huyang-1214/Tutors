// The app's own text in each Language, for the web app and the server. One file per area, each with an English and a
// Chinese dictionary; the Chinese is typed against the English, so a string missing from it fails the typecheck. A
// string with a value in it is a function, e.g. `hintsLeft: (count: number) => ...`.
import type { Language } from "../schemas";
import { briefingStrings, type BriefingStrings } from "./briefing";
import { grillStrings, type GrillStrings } from "./grill";
import { homeStrings, type HomeStrings } from "./home";
import { labelStrings, type LabelStrings } from "./labels";
import { learnStrings, type LearnStrings } from "./learn";
import { serverStrings, type ServerStrings } from "./server";
import { shellStrings, type ShellStrings } from "./shell";

export type Strings = {
  labels: LabelStrings;
  shell: ShellStrings;
  home: HomeStrings;
  briefing: BriefingStrings;
  grill: GrillStrings;
  learn: LearnStrings;
  server: ServerStrings;
};

function stringsIn(language: Language): Strings {
  return {
    labels: labelStrings[language],
    shell: shellStrings[language],
    home: homeStrings[language],
    briefing: briefingStrings[language],
    grill: grillStrings[language],
    learn: learnStrings[language],
    server: serverStrings[language],
  };
}

const strings: Record<Language, Strings> = { en: stringsIn("en"), zh: stringsIn("zh") };

// The same object every time for a Language.
export function stringsFor(language: Language): Strings {
  return strings[language];
}

// Each Language's name in its own language, whatever the current one is.
export const languageNames: Record<Language, string> = { en: "English", zh: "中文" };

// The `lang` attribute of the web document and the saved pages.
export const languageTags: Record<Language, string> = { en: "en", zh: "zh-CN" };
