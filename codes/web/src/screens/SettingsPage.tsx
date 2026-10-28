import { useEffect, useState, type ReactElement } from "react";
import {
  languageSchema,
  maxQuizLength,
  questionFormatSchema,
  textSizeSchema,
  type Language,
  type QuestionFormat,
  type TextSize,
} from "../../../shared/schemas";
import { languageNames, languageTags } from "../../../shared/strings";
import { fetchSettings, saveSettings } from "../api";
import { useLanguage, useProblemOf, useStrings } from "../language";
import { applyTextSize } from "../textSize";

const quizLengths = Array.from({ length: maxQuizLength }, (_, index) => index + 1);

// The app-wide Settings: the Language row, a toggle of the Languages, each named in its own, the current one pressed;
// then, once loaded, the Text size row, a toggle of the sizes with the saved one pressed, the Quiz length row, a list
// of 1 to 8 showing the saved one, and the Grill question formats row, a box for each format with the saved ones
// ticked, the last ticked one disabled so one always stays ticked. A choice saves at once, every control disabled while
// it does; a failed save shows its problem and keeps the old choice. A saved Text size is shown by the whole app at once.
export function SettingsPage(): ReactElement {
  const { shell: strings, labels } = useStrings();
  const problemOf = useProblemOf();
  const [language, setLanguage] = useLanguage();
  const [textSize, setTextSize] = useState<TextSize | null>(null);
  const [quizLength, setQuizLength] = useState<number | null>(null);
  const [grillFormats, setGrillFormats] = useState<QuestionFormat[] | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ error: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchSettings().then(
      (settings) => {
        if (!current) return;
        setTextSize(settings.textSize);
        setQuizLength(settings.quizLength);
        setGrillFormats(settings.grillFormats);
      },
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

  const chooseTextSize = async (next: TextSize): Promise<void> => {
    if (next === textSize) return;
    await saveWith(async () => {
      const saved = (await saveSettings({ textSize: next })).textSize;
      setTextSize(saved);
      applyTextSize(saved);
    });
  };

  const chooseQuizLength = async (next: number): Promise<void> => {
    if (next === quizLength) return;
    await saveWith(async () => setQuizLength((await saveSettings({ quizLength: next })).quizLength));
  };

  // Ticks or unticks one format, keeping the Setting's order.
  const toggleGrillFormat = async (ticked: QuestionFormat[], toggled: QuestionFormat): Promise<void> => {
    const next = questionFormatSchema.options.filter((format) => ticked.includes(format) !== (format === toggled));
    await saveWith(async () => setGrillFormats((await saveSettings({ grillFormats: next })).grillFormats));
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
      {textSize !== null && (
        <>
          <div className="settings-row">
            <span id="settings-text-size" className="settings-label">
              {strings.textSizeRow}
            </span>
            <div className="toggle" role="group" aria-labelledby="settings-text-size">
              {textSizeSchema.options.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === textSize}
                  disabled={saving}
                  onClick={() => void chooseTextSize(option)}
                >
                  {strings.textSizeNames[option]}
                </button>
              ))}
            </div>
          </div>
          <p className="muted">{strings.textSizeHelp}</p>
        </>
      )}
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
      {grillFormats !== null && (
        <>
          <div className="settings-row">
            <span id="settings-grill-formats" className="settings-label">
              {strings.grillFormatsRow}
            </span>
            <div className="settings-checks" role="group" aria-labelledby="settings-grill-formats">
              {questionFormatSchema.options.map((format) => {
                const ticked = grillFormats.includes(format);
                return (
                  <label key={format}>
                    <input
                      type="checkbox"
                      checked={ticked}
                      disabled={saving || (ticked && grillFormats.length === 1)}
                      onChange={() => void toggleGrillFormat(grillFormats, format)}
                    />{" "}
                    {labels.questionFormatNames[format]}
                  </label>
                );
              })}
            </div>
          </div>
          <p className="muted">{strings.grillFormatsHelp(grillFormats.length === 1 && grillFormats[0] === "single")}</p>
        </>
      )}
      {shownProblem !== null && <p className="problem">{shownProblem}</p>}
    </div>
  );
}
