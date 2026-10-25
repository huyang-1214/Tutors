import { useEffect, useId, type ReactElement, type ReactNode } from "react";

// A dialog: a centred card on the overlay, named by its heading. Escape or a click outside the card cancels.
export function Dialog({
  title,
  onCancel,
  children,
}: {
  title: ReactNode;
  onCancel: () => void;
  children: ReactNode;
}): ReactElement {
  const titleId = useId();
  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", cancelOnEscape);
    return () => window.removeEventListener("keydown", cancelOnEscape);
  }, [onCancel]);

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
