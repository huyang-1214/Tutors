// The Claude model picker, on the new-Session form and in the Session top bar.
import type { ReactElement } from "react";
import { modelSchema, type Model } from "../../../shared/schemas";
import { useStrings } from "../language";

const modelLabels: Record<Model, string> = {
  "claude-opus-5-5": "Opus 5.5",
  "claude-sonnet-5-5": "Sonnet 5.5",
  "claude-fable-5-1": "Fable 5.1",
};

export function ModelSelect({
  value,
  disabled = false,
  onChange,
}: {
  value: Model;
  disabled?: boolean;
  onChange: (model: Model) => void;
}): ReactElement {
  const strings = useStrings().shell;
  return (
    <select
      className="model-select"
      aria-label={strings.model}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(modelSchema.parse(event.target.value))}
    >
      {modelSchema.options.map((model) => (
        <option key={model} value={model}>
          {modelLabels[model]}
        </option>
      ))}
    </select>
  );
}
