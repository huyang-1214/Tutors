import { useState, type ReactElement } from "react";
import { languageSchema, type Language } from "../../../shared/schemas";
import { languageNames, languageTags } from "../../../shared/strings";
import { problemOf } from "../api";
import { useLanguage, useStrings } from "../language";

// The app-wide Settings: the Language row, a toggle of the Languages, each named in its own, the current one pressed.
// A choice saves at once; a failed save shows its problem and keeps the old choice.
export function SettingsPage(): ReactElement {
  const strings = useStrings().shell;
  const [language, setLanguage] = useLanguage();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const choose = async (next: Language): Promise<void> => {
    if (next === language) return;
    setSaving(true);
    try {
      await setLanguage(next);
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error, strings.serverNoAnswer));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-page">
      <h1>{strings.settingsHeading}</h1>
      <div className="settings-row">
        <span id="settings-language" className="settings-label">
          {strings.languageRow}
        </span>
        <div className="toggle" role="group" aria-labelledby="settings-language">
          {languageSchema.options.map((option) => (
            <button
              key={option}
              type="button"
              lang={languageTags[option]}
              aria-pressed={option === language}
              disabled={saving}
              onClick={() => void choose(option)}
            >
              {languageNames[option]}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">{strings.languageHelp}</p>
      {problem !== null && <p className="problem">{problem}</p>}
    </div>
  );
}
