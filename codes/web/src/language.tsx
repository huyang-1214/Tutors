// The Language the app's own text is in. main.tsx loads it from GET /api/settings before the app renders; the
// Settings page changes it through PUT /api/settings, and every component reading `useStrings()` re-renders at once.
// Without a LanguageProvider, as in most component tests, the text is English.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { Language, Settings, SettingsChange } from "../../shared/schemas";
import { languageTags, stringsFor, type Strings } from "../../shared/strings";
import { problemOf, saveSettings } from "./api";

type LanguageContextValue = {
  language: Language;
  // Saves the Language, then switches to it; a failed save throws and keeps the old one.
  setLanguage: (language: Language) => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue>({ language: "en", setLanguage: async () => {} });

// `save` is the PUT /api/settings call; tests pass their own.
export function LanguageProvider({
  initial,
  save = saveSettings,
  children,
}: {
  initial: Language;
  save?: (change: SettingsChange) => Promise<Settings>;
  children: ReactNode;
}): ReactElement {
  const [language, setLanguageState] = useState(initial);

  useEffect(() => {
    document.documentElement.lang = languageTags[language];
  }, [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage: async (next) => setLanguageState((await save({ language: next })).language),
    }),
    [language, save],
  );
  return <LanguageContext value={value}>{children}</LanguageContext>;
}

// The app's own text in the current Language, by area: `useStrings().shell.settingsHeading`.
export function useStrings(): Strings {
  return stringsFor(useContext(LanguageContext).language);
}

export function useLanguage(): [Language, (language: Language) => Promise<void>] {
  const { language, setLanguage } = useContext(LanguageContext);
  return [language, setLanguage];
}

// What a failed request shows: the API's own message, or "The server didn't respond." in the current Language.
export function useProblemOf(): (error: unknown) => string {
  const unreachable = useStrings().shell.serverNoAnswer;
  return useCallback((error: unknown) => problemOf(error, unreachable), [unreachable]);
}
