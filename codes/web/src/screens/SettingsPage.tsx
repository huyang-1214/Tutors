import { useEffect, useState, type ReactElement } from "react";
import {
  effortSchema,
  languageSchema,
  maxQuizLength,
  questionFormatSchema,
  textSizeSchema,
  type Language,
  type ModelsUpdated,
  type QuestionFormat,
  type Settings,
  type TextSize,
} from "../../../shared/schemas";
import { languageNames, languageTags } from "../../../shared/strings";
import { fetchSettings, saveSettings, updateModels } from "../api";
import { useLanguage, useProblemOf, useStrings } from "../language";
import { localDate } from "../localDate";
import { applyTextSize } from "../textSize";

const quizLengths = Array.from({ length: maxQuizLength }, (_, index) => index + 1);

// The app-wide Settings: the Language row, a toggle of the Languages, each named in its own, the current one pressed;
// then, once loaded, the Text size row, a toggle of the sizes with the saved one pressed, the Quiz length row, a list
// of 1 to 8 showing the saved one, and the Grill question formats row, a box for each format with the saved ones
// ticked, the last ticked one disabled so one always stays ticked; then the Model row, a list of the Model list's
// models, and the Effort row, a list of the Efforts that Model supports (hidden when it supports none); then the Update
// models button, beside it when the Model list was last updated (or, for the built-in list, the hint to press it). A
// choice saves at once, every control disabled while it does; a failed save shows its problem and keeps the old
// choice. A saved Text size is shown by the whole app at once. An update disables the button and the Model rows while
// it runs, then shows the new list, with the notice when the saved Model was switched, or why it failed.
export function SettingsPage(): ReactElement {
  const { shell: strings, labels } = useStrings();
  const problemOf = useProblemOf();
  const [language, setLanguage] = useLanguage();
  const [textSize, setTextSize] = useState<TextSize | null>(null);
  const [quizLength, setQuizLength] = useState<number | null>(null);
  const [grillFormats, setGrillFormats] = useState<QuestionFormat[] | null>(null);
  // The Model and Effort as the server resolved them, and the Model list they come from.
  const [modelChoice, setModelChoice] = useState<ModelSettings | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ error: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  // How the last "Update models" ended: its notice, if any, or its failure.
  const [updateOutcome, setUpdateOutcome] = useState<{ notice: ModelsUpdated["notice"] } | { failure: unknown } | null>(
    null,
  );

  useEffect(() => {
    let current = true;
    fetchSettings().then(
      (settings) => {
        if (!current) return;
        setTextSize(settings.textSize);
        setQuizLength(settings.quizLength);
        setGrillFormats(settings.grillFormats);
        setModelChoice(modelSettingsOf(settings));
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

  // The server answers the Effort it saved with the Model: the one chosen, or the fallback's.
  const chooseModel = async (next: string): Promise<void> => {
    await saveWith(async () => setModelChoice(modelSettingsOf(await saveSettings({ model: next }))));
  };

  const chooseEffort = async (next: string): Promise<void> => {
    const effort = effortSchema.parse(next);
    await saveWith(async () => setModelChoice(modelSettingsOf(await saveSettings({ effort }))));
  };

  const pressUpdateModels = async (): Promise<void> => {
    setUpdating(true);
    try {
      const updated = await updateModels();
      setModelChoice(modelSettingsOf(updated));
      setUpdateOutcome({ notice: updated.notice });
    } catch (failure) {
      setUpdateOutcome({ failure });
    } finally {
      setUpdating(false);
    }
  };

  const modelRow = modelChoice?.modelList.models.find(({ value }) => value === modelChoice.model);
  const efforts = modelRow?.supportsEffort === true ? modelRow.supportedEffortLevels : [];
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
      {modelChoice !== null && (
        <>
          <div className="settings-row">
            <label htmlFor="settings-model" className="settings-label">
              {strings.modelRow}
            </label>
            <select
              id="settings-model"
              className="settings-select"
              value={modelChoice.model}
              disabled={saving || updating}
              onChange={(event) => void chooseModel(event.target.value)}
            >
              {modelChoice.modelList.models.map(({ value, displayName, resolvedModel }) => (
                <option key={value} value={value}>
                  {resolvedModel === undefined || resolvedModel === value
                    ? displayName
                    : strings.modelAlias(displayName, resolvedModel)}
                </option>
              ))}
            </select>
          </div>
          {efforts.length > 0 && (
            <div className="settings-row">
              <label htmlFor="settings-effort" className="settings-label">
                {strings.effortRow}
              </label>
              <select
                id="settings-effort"
                className="settings-select"
                value={modelChoice.effort ?? ""}
                disabled={saving || updating}
                onChange={(event) => void chooseEffort(event.target.value)}
              >
                {modelChoice.effort === undefined && <option value="">{strings.effortModelDefault}</option>}
                {efforts.map((effort) => (
                  <option key={effort} value={effort}>
                    {strings.effortNames[effort]}
                  </option>
                ))}
              </select>
            </div>
          )}
          <p className="muted">{strings.modelHelp}</p>
          <div className="settings-row">
            <button type="button" disabled={saving || updating} onClick={() => void pressUpdateModels()}>
              {strings.updateModels}
            </button>
            <span className="muted">
              {modelChoice.modelList.updatedAt === null
                ? strings.modelListBuiltIn
                : strings.modelListUpdated(localDate(modelChoice.modelList.updatedAt))}
            </span>
          </div>
          {updateOutcome !== null && "notice" in updateOutcome && updateOutcome.notice !== undefined && (
            <p className="muted">{strings.modelSwitched(updateOutcome.notice.from, updateOutcome.notice.to)}</p>
          )}
          {updateOutcome !== null && "failure" in updateOutcome && (
            <p className="problem">{strings.modelUpdateFailed(problemOf(updateOutcome.failure))}</p>
          )}
        </>
      )}
      {shownProblem !== null && <p className="problem">{shownProblem}</p>}
    </div>
  );
}

type ModelSettings = Pick<Settings, "model" | "effort" | "modelList">;

const modelSettingsOf = ({ model, effort, modelList }: Settings): ModelSettings => ({ model, effort, modelList });
