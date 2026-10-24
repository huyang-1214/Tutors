import { useState, type ReactElement } from "react";
import type { GlossaryTerm } from "../../../shared/schemas";
import { MathText } from "./MathText";

// Rendered text that turns into an input when clicked (or on Enter or Space); leaving the input hands back its value.
// An empty value always shows the input.
export function EditableMathText({
  value,
  onDone,
  placeholder,
  multiline = false,
  disabled = false,
  autoFocus = false,
  glossary,
}: {
  value: string;
  onDone: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  glossary?: readonly GlossaryTerm[];
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null && value !== "") {
    const startEditing = () => !disabled && setDraft(value);
    return (
      <span
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        className="editable-text"
        title="Click to edit"
        onClick={startEditing}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          startEditing();
        }}
      >
        <MathText text={value} glossary={glossary} />
      </span>
    );
  }

  const props = {
    className: "text-input",
    value: draft ?? value,
    placeholder,
    "aria-label": placeholder,
    disabled,
    // Opened by a click or a key, or a card just added: either way the learner means to type now.
    autoFocus: draft !== null || autoFocus,
    onChange: (event: { target: { value: string } }) => setDraft(event.target.value),
    onBlur: () => {
      const done = draft ?? value;
      setDraft(null);
      onDone(done);
    },
  };
  return multiline ? (
    <textarea rows={2} {...props} />
  ) : (
    <input
      {...props}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}
