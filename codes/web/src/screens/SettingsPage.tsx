import { useEffect, useState, type ReactElement } from "react";
import { languageSchema, maxQuizLength, type Language } from "../../../shared/schemas";
import { languageNames, languageTags } from "../../../shared/strings";
import { fetchSettings, saveSettings } from "../api";
import { useLanguage, useProblemOf, useStrings } from "../language";

const quizLengths = Array.from({ length: maxQuizLength }, (_, index) => index + 1);

// The app-wide Settings: the Language row, a toggle of the Languages, each named in its own, the current one pressed;
// then the Quiz length row, a list of 1 to 8 showing the saved one, shown once loaded. A choice saves at once, every
// control disabled while it does; a failed save shows its problem and keeps the old choice.
export function SettingsPage(): ReactElement {
  const strings = useStrings().shell;
  const problemOf = useProblemOf();
  const [language, setLanguage] = useLanguage();
  const [quizLength, setQuizLength] = useState<number | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ error: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchSettings().then(
      (settings) => current && setQuizLength(settings.quizLength),
      (error: unknown) => current && setLoadFailure({ error }),
    );
    return () => {
      current = false;
    };
  }, []);

  // Runs one save, with every control disabled until it ends.
  const saveWith = async (save: () => Promise<void>): Promise<void> => {
    setSaving(true);
    try {
      await save();
      setProblem(null);
    } catch (error) {
      setProblem(problemOf(error));
    } finally {
      setSaving(false);
    }
  };

  const choose = async (next: Language): Promise<void> => {
    if (next === language) return;
    await saveWith(() => setLanguage(next));
  };

  const chooseQuizLength = async (next: number): Promise<void> => {
    if (next === quizLength) return;
    await saveWith(async () => setQuizLength((await saveSettings({ quizLength: next })).quizLength));
  };

  const shownProblem = problem ?? (loadFailure === null ? null : problemOf(loadFailure.error));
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
      {quizLength !== null && (
        <>
          <div className="settings-row">
            <label htmlFor="settings-quiz-length" className="settings-label">
              {strings.quizLengthRow}
            </label>
            <select
              id="settings-quiz-length"
              className="settings-select"
              value={quizLength}
              disabled={saving}
              onChange={(event) => void chooseQuizLength(Number(event.target.value))}
            >
              {quizLengths.map((length) => (
                <option key={length} value={length}>
                  {length}
                </option>
              ))}
            </select>
          </div>
          <p className="muted">{strings.quizLengthHelp}</p>
        </>
      )}
      {shownProblem !== null && <p className="problem">{shownProblem}</p>}
    </div>
  );
}
